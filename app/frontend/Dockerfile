FROM nginx:1.30-alpine-slim

# Let nginx run without root: no user switch, and a pid file it can write
RUN sed -i -e '/^user /d' -e 's,^pid .*,pid /tmp/nginx.pid;,' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/

# 101 is the nginx user; Kubernetes needs the number to check it isn't root
USER 101
EXPOSE 8080
