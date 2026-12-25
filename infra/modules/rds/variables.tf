variable "name" {
  description = "Name of the database instance and its resources"
  type        = string
}

variable "vpc_id" {
  description = "VPC the database runs in"
  type        = string
}

variable "subnet_ids" {
  description = "Database subnet IDs (no internet route)"
  type        = list(string)
}

variable "allowed_security_group_id" {
  description = "Security group allowed to connect to the database"
  type        = string
}

variable "database_name" {
  description = "Database created on first start, also used as the login name"
  type        = string
}

variable "instance_class" {
  description = "RDS instance class"
  type        = string
}
