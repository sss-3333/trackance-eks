output "configure_kubectl" {
  description = "Command that connects kubectl to the cluster"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name} --profile trackance-eks"
}

output "database_host" {
  description = "Database hostname for the app's Kubernetes Secret"
  value       = module.rds.host
}

output "database_password" {
  description = "Database password for the app's Kubernetes Secret"
  value       = module.rds.password
  sensitive   = true
}
