variable "name" {
  description = "Name prefix for the VPC and its resources"
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
}

variable "public_subnets" {
  description = "Public subnet CIDRs keyed by availability zone (NLB and NAT gateway)"
  type        = map(string)

  validation {
    condition     = length(var.public_subnets) >= 2
    error_message = "Provide public subnets in at least two availability zones."
  }
}

variable "private_subnets" {
  description = "Private subnet CIDRs keyed by availability zone (EKS nodes and pods)"
  type        = map(string)

  validation {
    condition     = length(var.private_subnets) >= 2
    error_message = "EKS needs subnets in at least two availability zones."
  }
}

variable "database_subnets" {
  description = "Database subnet CIDRs keyed by availability zone (RDS, no internet route)"
  type        = map(string)

  validation {
    condition     = length(var.database_subnets) >= 2
    error_message = "An RDS subnet group needs at least two availability zones."
  }
}
