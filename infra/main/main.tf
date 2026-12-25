module "vpc" {
  source = "../modules/vpc"

  name     = var.project_name
  vpc_cidr = "10.0.0.0/16"

  public_subnets = {
    "${var.aws_region}a" = "10.0.0.0/24"
    "${var.aws_region}b" = "10.0.1.0/24"
  }

  # Larger ranges because every pod takes an IP from these subnets
  private_subnets = {
    "${var.aws_region}a" = "10.0.16.0/20"
    "${var.aws_region}b" = "10.0.32.0/20"
  }

  database_subnets = {
    "${var.aws_region}a" = "10.0.2.0/24"
    "${var.aws_region}b" = "10.0.3.0/24"
  }
}

module "eks" {
  source = "../modules/eks"

  name                 = var.project_name
  kubernetes_version   = "1.36"
  subnet_ids           = module.vpc.private_subnet_ids
  admin_principal_arns = ["arn:aws:iam::024562127247:user/iam-safaa"]

  # Free-tier eligible; raise node_count to 4 when monitoring is added
  node_instance_type = "t3.small"
  node_count         = 3
  node_max_count     = 4
}

module "rds" {
  source = "../modules/rds"

  name                      = var.project_name
  vpc_id                    = module.vpc.vpc_id
  subnet_ids                = module.vpc.database_subnet_ids
  allowed_security_group_id = module.eks.cluster_security_group_id
  database_name             = "trackance"
  instance_class            = "db.t4g.micro"
}

# Created outside Terraform so destroying this environment never breaks the domain
data "aws_route53_zone" "app" {
  name = "eks.trackance.co.uk"
}

module "iam" {
  source = "../modules/iam"

  name             = var.project_name
  cluster_name     = module.eks.cluster_name
  route53_zone_arn = data.aws_route53_zone.app.arn
}
