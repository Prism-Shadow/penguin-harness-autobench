# 02 · Build the environment

Recreate the working conditions a solver would encounter. Build a self-contained workspace in `harbor_tasks/<task_id>/environment/` with the files, services and tools the task needs. Preserve realistic dependencies between components.

## Make the build reproducible

Pin the base image and dependencies. Use explicit fixture paths in `COPY` instructions. If the task needs a Git repository or installed packages, initialize them during the build. Keep host history and dependency directories out of the build context.

## Check the solver's view

Start the image from a clean build. Verify that named inputs and tools exist, services work and intended output locations are writable. Public smoke tests can check readiness. Keep hidden acceptance cases and comments that explain the solution out of the workspace.
