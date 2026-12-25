# Credentials come from the environment: ARM_SUBSCRIPTION_ID with the az login session, and
# CLOUDFLARE_API_TOKEN.
provider "azurerm" {
  features {}

  # A new subscription has neither of these registered, and nothing here works without them.
  resource_providers_to_register = ["Microsoft.Compute", "Microsoft.Network"]
}

provider "cloudflare" {}
