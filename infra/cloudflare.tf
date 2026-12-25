data "cloudflare_zone" "daw" {
  filter = {
    name = var.domain
  }
}

data "cloudflare_ip_ranges" "cloudflare" {}

# Proxied, so the name resolves to Cloudflare and the VM's IP stays out of DNS. No record for
# dev: it is reached through an SSH tunnel only.
resource "cloudflare_dns_record" "daw" {
  zone_id = data.cloudflare_zone.daw.zone_id
  name    = var.hostname
  type    = "A"
  content = azurerm_public_ip.daw.ip_address
  proxied = true
  ttl     = 1 # automatic, required for proxied records
}

# Cloudflare checks the Origin CA certificate on the VM.
resource "cloudflare_zone_setting" "ssl" {
  zone_id    = data.cloudflare_zone.daw.zone_id
  setting_id = "ssl"
  value      = "strict"
}

# Port 80 on the VM is closed, so the HTTP to HTTPS redirect happens here.
resource "cloudflare_zone_setting" "always_use_https" {
  zone_id    = data.cloudflare_zone.daw.zone_id
  setting_id = "always_use_https"
  value      = "on"
}
