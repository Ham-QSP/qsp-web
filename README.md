# QSP Web frontend application

## Developers
### 💿 Install
Set up a githut personal access token from https://github.com/settings/personal-access-tokens/
Genereate a new Personal Access Token classic with at least the following scopes :

`read:packages`

Then edit your ~/.npmrc file to add the following lines:
```
//npm.pkg.github.com/:_authToken=ghp_xxxxxxxxxxxxxxxxxxxx
@ham-qsp:registry=https://npm.pkg.github.com
```

Set up your project using your preferred package manager. Use the corresponding command to install the dependencies:
`npm install`  

## Versions

The footer shows the version of the build, from `build/appVersion.ts`:

- **Release**: the version given to the Release workflow (`0.5.0`). The workflow writes it in `package.json` before the build, without committing it; the image is pushed as `f4fez/qsp-web:0.5.0` and `:latest`.
- **Snapshot**: after each merge on `main`, the next patch, the number of the workflow run and the commit (`0.4.1-snapshot.42+873e957`). The image is pushed as `f4fez/qsp-web:snapshot` and `:0.4.1-snapshot.42-873e957`, since a Docker tag cannot hold a `+`.
- **Development build**: from `git describe`, the next patch, the commits since the last release and the commit (`0.4.1-dev.13+873e957`), with `.dirty` when changes are not committed. A build on the tag of a release shows the release.

The next patch comes after the last release and before the next one, whatever it is, so that the versions sort as SemVer says.
