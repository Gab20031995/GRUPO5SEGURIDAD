# =====================================================================
#  nutrianimales-srv01 — servidor SSH dedicado del Proyecto II
#  Su sshd_config (./srv01/conf/sshd_config) es el archivo crítico que vigila
#  script/hash_sshd.sh (alertas C1/C2, ISO A.8.9 / A.8.32).
# =====================================================================
FROM alpine:3.20
RUN apk add --no-cache openssh-server \
 && ssh-keygen -A \
 && adduser -D -s /bin/sh soporte \
 && (passwd -l soporte || true)   # adduser -D ya la deja bloqueada en Alpine reciente
EXPOSE 22
# -D primer plano, -e logs a stdout, -f config montada desde ./srv01/conf
CMD ["/usr/sbin/sshd", "-D", "-e", "-f", "/etc/ssh/conf/sshd_config"]
