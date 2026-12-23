module "ecr" {
  source = "../modules/ecr"

  name_prefix  = var.project_name
  repositories = ["frontend", "backend"]
}
