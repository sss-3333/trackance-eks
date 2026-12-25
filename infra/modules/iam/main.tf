# One role per tool. Each key is both the namespace and the service account name,
# so the Helm releases must use the same names
locals {
  policies = {
    external-dns = [
      {
        Effect = "Allow"
        Action = [
          "route53:ChangeResourceRecordSets",
          "route53:ListResourceRecordSets"
        ]
        Resource = var.route53_zone_arn
      },
      {
        # Finding zones does not support resource-level permissions
        Effect   = "Allow"
        Action   = "route53:ListHostedZones"
        Resource = "*"
      }
    ]

    cert-manager = [
      {
        # Let's Encrypt DNS checks only need TXT records
        Effect   = "Allow"
        Action   = "route53:ChangeResourceRecordSets"
        Resource = var.route53_zone_arn
        Condition = {
          "ForAllValues:StringEquals" = {
            "route53:ChangeResourceRecordSetsRecordTypes" = ["TXT"]
          }
        }
      },
      {
        Effect   = "Allow"
        Action   = "route53:ListResourceRecordSets"
        Resource = var.route53_zone_arn
      },
      {
        Effect   = "Allow"
        Action   = "route53:GetChange"
        Resource = "arn:aws:route53:::change/*"
      },
      {
        # Finding zones does not support resource-level permissions
        Effect   = "Allow"
        Action   = "route53:ListHostedZonesByName"
        Resource = "*"
      }
    ]
  }
}

resource "aws_iam_role" "this" {
  for_each = local.policies

  name = "${var.name}-${each.key}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "pods.eks.amazonaws.com" }
        Action    = ["sts:AssumeRole", "sts:TagSession"]
      }
    ]
  })
}

resource "aws_iam_role_policy" "this" {
  for_each = local.policies

  name = "route53"
  role = aws_iam_role.this[each.key].id

  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = each.value
  })
}

resource "aws_eks_pod_identity_association" "this" {
  for_each = local.policies

  cluster_name    = var.cluster_name
  namespace       = each.key
  service_account = each.key
  role_arn        = aws_iam_role.this[each.key].arn
}
