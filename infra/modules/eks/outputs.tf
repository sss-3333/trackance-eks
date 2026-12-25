output "cluster_name" {
  description = "EKS cluster name"
  value       = aws_eks_cluster.this.name
}

output "cluster_security_group_id" {
  description = "Security group shared by the control plane and nodes"
  value       = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id
}
