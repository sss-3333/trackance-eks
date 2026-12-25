output "host" {
  description = "Database hostname (PGHOST)"
  value       = aws_db_instance.this.address
}

output "password" {
  description = "Database password (PGPASSWORD)"
  value       = random_password.this.result
  sensitive   = true
}
