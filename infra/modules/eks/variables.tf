variable "name" {
  description = "Cluster name, also used as a prefix for its resources"
  type        = string
}

variable "kubernetes_version" {
  description = "Kubernetes version for the control plane, nodes and add-ons"
  type        = string
}

variable "subnet_ids" {
  description = "Private subnet IDs for the control plane interfaces and nodes"
  type        = list(string)
}

variable "admin_principal_arns" {
  description = "IAM users or roles that get full kubectl access"
  type        = set(string)
}

variable "node_instance_type" {
  description = "EC2 instance type for the nodes"
  type        = string
}

variable "node_count" {
  description = "Number of nodes to run"
  type        = number
}

variable "node_max_count" {
  description = "Maximum number of nodes"
  type        = number
}
