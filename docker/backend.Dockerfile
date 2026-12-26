# The published backend image lets only root execute its binaries. This makes
# them executable by everyone, so the server can run as an ordinary user.
FROM ghcr.io/convex/convex-backend@sha256:3556a7d15dfd037b0c82c2dba3f4d7103eb800a1d11de4112a5460f336f8a06b
RUN chmod 755 /convex/convex-local-backend /convex/generate_key /convex/*.sh
USER 1000:1000
