output "public_ip" {
  value = azurerm_public_ip.daw.ip_address
}

output "ssh_command" {
  value = "ssh -i ~/.ssh/daw_azure ${var.admin_username}@${azurerm_public_ip.daw.ip_address}"
}

output "url" {
  value = "https://${var.hostname}"
}
