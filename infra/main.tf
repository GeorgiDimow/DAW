resource "azurerm_resource_group" "daw" {
  name     = "daw-prod"
  location = var.location
}

resource "azurerm_virtual_network" "daw" {
  name                = "daw-prod-vnet"
  location            = azurerm_resource_group.daw.location
  resource_group_name = azurerm_resource_group.daw.name
  address_space       = ["10.10.0.0/16"]
}

resource "azurerm_subnet" "daw" {
  name                 = "daw-prod-subnet"
  resource_group_name  = azurerm_resource_group.daw.name
  virtual_network_name = azurerm_virtual_network.daw.name
  address_prefixes     = ["10.10.1.0/24"]
}

resource "azurerm_public_ip" "daw" {
  name                = "daw-prod-ip"
  location            = azurerm_resource_group.daw.location
  resource_group_name = azurerm_resource_group.daw.name
  allocation_method   = "Static"
  sku                 = "Standard"
}

# Only HTTPS from Cloudflare and SSH from one address. Ports 80 and 6443 stay closed:
# Cloudflare redirects HTTP itself, and the Kubernetes API is reached through an SSH tunnel.
resource "azurerm_network_security_group" "daw" {
  name                = "daw-prod-nsg"
  location            = azurerm_resource_group.daw.location
  resource_group_name = azurerm_resource_group.daw.name

  security_rule {
    name                       = "https-from-cloudflare"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "443"
    source_address_prefixes    = data.cloudflare_ip_ranges.cloudflare.ipv4_cidrs
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "ssh-from-admin"
    priority                   = 110
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = var.ssh_allowed_cidr
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "daw" {
  subnet_id                 = azurerm_subnet.daw.id
  network_security_group_id = azurerm_network_security_group.daw.id
}

resource "azurerm_network_interface" "daw" {
  name                = "daw-prod-nic"
  location            = azurerm_resource_group.daw.location
  resource_group_name = azurerm_resource_group.daw.name

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.daw.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.daw.id
  }
}

resource "azurerm_linux_virtual_machine" "daw" {
  name                            = "daw-prod-vm"
  location                        = azurerm_resource_group.daw.location
  resource_group_name             = azurerm_resource_group.daw.name
  size                            = var.vm_size
  admin_username                  = var.admin_username
  disable_password_authentication = true
  network_interface_ids           = [azurerm_network_interface.daw.id]
  custom_data                     = base64encode(file("${path.module}/cloud-init.yaml"))

  admin_ssh_key {
    username   = var.admin_username
    public_key = file(pathexpand(var.ssh_public_key_path))
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
    disk_size_gb         = 30
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  # A change to cloud-init would otherwise replace the VM, and with it the disk that holds the
  # prod database. Cloud-init only sets up the first boot; Argo CD does the rest.
  lifecycle {
    ignore_changes = [custom_data]
  }
}
