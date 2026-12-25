output "vpc_id" {
  description = "VPC ID"
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "Public subnet IDs"
  value       = [for subnet in aws_subnet.public : subnet.id]
}

output "private_subnet_ids" {
  description = "Private subnet IDs"
  value       = [for subnet in aws_subnet.private : subnet.id]

  # Anything placed in these subnets needs the NAT route to be ready first
  depends_on = [
    aws_route.private_nat,
    aws_route_table_association.private
  ]
}

output "database_subnet_ids" {
  description = "Database subnet IDs"
  value       = [for subnet in aws_subnet.database : subnet.id]
}
