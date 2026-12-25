variable "location" {
  description = "Azure region. The student subscription allows only a few."
  type        = string
}

variable "vm_size" {
  description = "An x86 size: the images are not built for ARM."
  type        = string
}

variable "admin_username" {
  type    = string
  default = "daw"
}

variable "ssh_public_key_path" {
  type = string
}

variable "ssh_allowed_cidr" {
  description = "The one address range allowed to reach SSH, for example a home IP with /32."
  type        = string

  validation {
    condition     = can(cidrhost(var.ssh_allowed_cidr, 0)) && var.ssh_allowed_cidr != "0.0.0.0/0"
    error_message = "ssh_allowed_cidr must be a CIDR range, and not 0.0.0.0/0."
  }
}

variable "domain" {
  description = "The Cloudflare zone."
  type        = string
  default     = "georgidimow.com"
}

variable "hostname" {
  description = "Where prod is served."
  type        = string
  default     = "daw.georgidimow.com"
}
