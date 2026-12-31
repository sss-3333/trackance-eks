# Trackance on EKS - Client Project Status Tracker

A lightweight project status tracker for freelancers and small teams,
containerised with Docker, deployed to AWS EKS with Argo CD, and provisioned
with Terraform, with HTTPS on a custom domain and CI/CD pipelines behind it.

**Live:** [https://eks.trackance.co.uk](https://eks.trackance.co.uk)

## Live Demo

[Watch the demo on Loom](https://www.loom.com/share/11016f7f5c254a9184f7959b15378f22)

## Overview

This is the next step on from my [ECS project](https://github.com/sss-3333/ECS-project),
which ran Trackance as a single container on ECS Fargate. I built this version to
learn how the same app is deployed end-to-end on Kubernetes, using GitOps.

The app is a client project tracker. For this version I split it into a separate
frontend and backend, and replaced the JSON file with a PostgreSQL database. It
has two accounts, `admin` and `demo`. Both have the same access, but each one only
sees its own projects.

**Stack:** Node.js / Express backend, HTML/CSS/JS frontend on NGINX, PostgreSQL.
Docker (non-root). Terraform. AWS (EKS, RDS, VPC, Route 53, ECR). Kubernetes
(Helm, Argo CD, Traefik, cert-manager, ExternalDNS, Prometheus, Grafana).
GitHub Actions with OIDC.

---

## AWS Components

- **EKS** - managed Kubernetes control plane, with three `t3.small` worker nodes
- **RDS PostgreSQL** - private database, only reachable from the cluster on port 5432
- **Network Load Balancer** - created by Kubernetes for Traefik, passes traffic into the cluster
- **VPC** - 2 Availability Zones; public subnets for the load balancer and NAT Gateway, private subnets for the nodes, database subnets for RDS
- **Internet Gateway** - internet access for the public subnets
- **NAT Gateway** - outbound-only internet access for the nodes (single, shared across both AZs)
- **Route 53** - hosted zone for the custom domain
- **ECR** - private image repositories for the frontend and backend, immutable tags
- **CloudWatch Logs** - EKS control plane logs
- **IAM** - OIDC role for the pipelines, plus Pod Identity roles for cert-manager and ExternalDNS
- **S3** - Terraform state, with native locking

## Kubernetes Components

- **Argo CD** - watches this repo and keeps the cluster matching it
- **Traefik** - receives all web traffic and routes it using the Gateway API
- **cert-manager** - gets and renews the TLS certificate from Let's Encrypt
- **ExternalDNS** - creates the Route 53 record for the domain
- **Prometheus and Grafana** - collect and display cluster metrics
- **Trackance** - my own Helm chart for the frontend, backend and database migration

## Architecture

![Architecture diagram](/docs/architecture.png)

Solid arrows = real traffic (what a user's request or a node's own outbound connection actually travels through)
Dashed arrows = configuration, permissions, or deployment relationships

**How it all fits together:**
- A request starts with a DNS lookup against Route 53, resolving
  `eks.trackance.co.uk` to the Network Load Balancer
- Traffic enters through the Internet Gateway and hits the load balancer, which
  passes it to Traefik inside the cluster
- Traefik redirects HTTP to HTTPS and handles the TLS certificate. It sends `/`
  to the frontend and `/api` to the backend
- The backend connects to RDS over TLS. The database sits in its own subnets, and
  its security group only allows traffic from the cluster
- The nodes run in private subnets, so their outbound connections (such as pulling
  images) go out through the NAT Gateway
- GitHub Actions authenticates to AWS using OIDC (no stored AWS keys), pushes
  images to ECR, and runs Terraform
- Argo CD runs inside the cluster and pulls the Kubernetes files from this repo,
  so the pipelines never need access to the cluster

A few specific decisions worth explaining:

- **Terraform for AWS, Argo CD for Kubernetes.** Terraform builds the cluster and
  everything around it. Argo CD manages what runs inside it. Only Argo CD itself
  is installed by hand, because it can't install itself.
- **App of apps.** `root.yaml` points Argo CD at `kubernetes/argocd/apps`, so
  adding a file there adds an application to the cluster.
- **Gateway API with Traefik.** Gateway API is the newer replacement for Ingress,
  and it keeps the entry point (`Gateway`) separate from the routes (`HTTPRoute`).
- **Pod Identity instead of permissions on the nodes.** Only cert-manager and
  ExternalDNS can change DNS records, and only in this one hosted zone.
- **One NAT Gateway and a single-AZ database.** Running one of each per AZ is more
  resilient, but costs more than this project needs.
- **GitHub OIDC and the state bucket live in their own `bootstrap/` state,** so
  destroying the main infrastructure can't remove the pipeline's own access.
- **The GitHub Actions role uses `AdministratorAccess`.** This is a shortcut, as the
  pipeline creates networking, EKS, RDS and IAM. Only this repo's `main` branch and
  `production` environment can use the role. I'd replace it with a least-privilege
  policy in a real environment.

---

## Project Structure

```
trackance-eks/
├── app/
│   ├── frontend/               # static site served by NGINX
│   └── backend/                # Express API, migrations and tests
├── infra/
│   ├── bootstrap/              # state bucket and GitHub OIDC role
│   ├── main/                   # connects the modules together
│   └── modules/
│       ├── vpc/
│       ├── eks/
│       ├── rds/
│       ├── iam/
│       └── ecr/
├── kubernetes/
│   ├── argocd/
│   │   ├── root.yaml           # app of apps
│   │   ├── apps/               # one file per application
│   │   └── issuers/            # Let's Encrypt issuer
│   └── helm/
│       ├── trackance/          # my own chart
│       ├── argocd/             # values for each tool
│       ├── traefik/
│       ├── cert-manager/
│       ├── external-dns/
│       └── monitoring/
├── docs/                       # architecture diagram
├── .github/workflows/
│   ├── build.yml
│   ├── terraform-deploy.yml
│   └── terraform-destroy.yml
├── compose.yaml                # run the app locally
└── README.md
```

## CI/CD Pipelines

| Pipeline | Trigger | What it does |
|---|---|---|
| **Build and Push** | Push to `app/`, or manual | Builds both images, scans them with Trivy, tags with the commit SHA, pushes to ECR |
| **Terraform Deploy** | Push to `infra/main` or `infra/modules`, or manual | `fmt`, Checkov, `validate`, `plan`, then waits for my approval before `apply` |
| **Terraform Destroy** | Manual only, requires typing `destroy` to confirm | Tears down the main infrastructure |

All three authenticate to AWS via GitHub OIDC - no long-lived AWS keys stored
anywhere in the repo or GitHub secrets.

Argo CD handles the last step. To release a new version, I change the image tag in
`kubernetes/helm/trackance/values.yaml` and push, and Argo CD rolls it out.

---

## Project Management

I planned and tracked this build with [GitHub Projects](https://github.com/sss-3333/trackance-eks/projects),
which is built into the repo. Each piece of work is a
[GitHub issue](https://github.com/sss-3333/trackance-eks/issues?q=is%3Aissue) on the board:

- **Split by area** - labels separate the one-off bootstrap, Terraform modules,
  Kubernetes, CI/CD and documentation
- **Acceptance criteria** - each Terraform module issue lists what it needs before it
  counts as done, and which issues it depends on
- **Decisions recorded** - closing comments link to the commits and explain anything
  that changed. For example, I planned an
  [ALB module](https://github.com/sss-3333/trackance-eks/issues/10), but replaced it with
  Traefik behind a Network Load Balancer

---

## Local Setup

**Clone the repo:**
```bash
git clone https://github.com/sss-3333/trackance-eks.git
cd trackance-eks
```

**Run the app locally (needs Docker):**
```bash
cp .env.example .env   # then set your own passwords and session secret
docker compose up --build -d
# visit http://localhost:8080
```

**Run the backend unit tests:**
```bash
cd app/backend
npm ci
npm test
```

**Reproduce the infrastructure:**

You'll need an AWS account, Terraform, the AWS CLI, kubectl, Helm, and a domain
with a Route 53 hosted zone. Replace my account ID, bucket name, domain, database
address and repo URL with your own.

```bash
# 1. One-time: state bucket and GitHub OIDC role
cd infra/bootstrap
terraform init
terraform apply
```

2. Add the role's ARN to GitHub as a repository variable called `AWS_ROLE_ARN`,
   and create a `production` environment with yourself as the reviewer.
3. Run **Terraform Deploy**, then **Build and Push**, from the Actions tab.
4. Put your new image tags in `kubernetes/helm/trackance/values.yaml` and push.

```bash
# 5. Connect to the cluster and install Argo CD
aws eks update-kubeconfig --name trackance-eks --region eu-west-2
helm repo add argo https://argoproj.github.io/argo-helm
helm install argocd argo/argo-cd --version 10.20.14 \
  --namespace argocd --create-namespace \
  -f kubernetes/helm/argocd/values.yaml
```

6. Create a Secret called `backend-secrets` in the `trackance` namespace, containing
   `PGPASSWORD`, `SESSION_SECRET`, `ADMIN_PASSWORD` and `DEMO_PASSWORD`.

```bash
# 7. Hand everything else over to Argo CD
kubectl apply -f kubernetes/argocd/root.yaml
```

**Tearing it down:**

Remove the Traefik application first. Kubernetes created its load balancer, so
Terraform doesn't know about it, and it will stop the VPC from being deleted. Then
run **Terraform Destroy** from the Actions tab.

---

## Challenges & What I Learned

- **One rejected Helm value took down three other things.** My Traefik values
  included a setting that version of the chart doesn't allow, so Traefik never
  installed. Traefik's application also installs the Gateway API types, so
  cert-manager and ExternalDNS kept crashing and my Gateway couldn't be created. The
  crashing pods were only a symptom. The real error was in Argo CD, on the Traefik
  application.
- **"Healthy" doesn't mean "deployed".** Argo CD showed Traefik as `Healthy` while
  its sync status was `Unknown`, because nothing had been installed that could be
  unhealthy. I now check both columns.
- **Two tools can be healthy and still not work together.** Traefik was running, but
  it served its own default certificate instead of mine. Its logs showed it needed newer
  Gateway API types than the ones I had installed, so it was ignoring my Gateway. I
  moved to the previous Traefik version, which works with the types I have.
- **Restarting Grafana took my site down.** One of my nodes kept freezing, and the first
  time it took Traefik and the live site with it. The Grafana chart was generating a new
  random password when Argo CD synced, which restarted Grafana. Each restart ran the old
  and new copies side by side at about 400 MB each, and Prometheus showed the node's free
  memory falling from about 540 MB to 65 MB. I set `maxSurge: 0` so the old copy stops
  before the new one starts, and rebooted the frozen node to get Argo CD syncing again.
  The password still changes, so the next step is to give Grafana a fixed one from a
  Kubernetes Secret.
- **Not every problem is in the code.** With everything else fixed, my load balancer
  stayed on `<pending>`. The events on the Kubernetes service showed that AWS was
  refusing to create load balancers on my account, so no change to my files would have
  helped.
- **An environment name is part of the pipeline's identity.** My apply job failed
  with an OIDC `AccessDenied` error because the workflow used a different GitHub
  environment name from the one my IAM role trusted. The two have to match exactly.
- **A Terraform plan can contain secrets.** Mine includes the database password, and
  this repo is public, so the pipeline passes the plan between jobs through the
  private S3 bucket instead of a GitHub artifact.

---

## Features To Add Later

- Run the backend tests in the build pipeline
- Update the image tag in Git automatically after each build
- A least-privilege policy for the GitHub Actions role
- A separate database login for the app, with fewer permissions than the migration
