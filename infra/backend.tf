terraform {
  backend "s3" {
    bucket       = "trackance-eks-tfstate-024562127247"
    key          = "infra/terraform.tfstate"
    region       = "eu-west-2"
    encrypt      = true
    use_lockfile = true
  }
}