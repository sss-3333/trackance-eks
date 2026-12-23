variable "name_prefix" {
  description = "Prefix for repository names"
  type        = string
}

variable "repositories" {
  description = "Application components that need an ECR repository"
  type        = set(string)
}
