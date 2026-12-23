output "repository_urls" {
  description = "ECR repository URLs by application component"
  value       = { for name, repo in aws_ecr_repository.app : name => repo.repository_url }
}
