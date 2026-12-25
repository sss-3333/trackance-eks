variable "name" {
  description = "Prefix for role names"
  type        = string
}

variable "cluster_name" {
  description = "EKS cluster the roles are linked to"
  type        = string
}

variable "route53_zone_arn" {
  description = "ARN of the hosted zone the roles may change"
  type        = string
}
