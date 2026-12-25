# Preparing a local Git repository

Work in the new, extracted project folder. Keep the existing PHP repository and the older phased project separate. The commands below create a local commit only.

1. Check that the folder contains package.json and .gitignore and that npm test passes.
2. Confirm you have rights to share all code and images. Replace any third-party assets you cannot publish. Use fictional data in demo screenshots and remove personal details, addresses, OTPs and admin setup codes.
3. If this folder is inside an existing Git checkout, inspect that repository before initializing another one. For a fresh, independent folder run the following.

```bat
git init -b main
git check-ignore .env node_modules/
git add .gitignore .env.example README.md package.json package-lock.json start.js db.js catalog.js admin auth customer database docs donation public restaurant tests
git status --short
git diff --cached --stat
git ls-files .env
```

The ignore check should list .env and node_modules/. The final command must have no output. The .env.example file contains placeholders and belongs in Git. Review staged changes before committing. If a secret was ever pushed to a repository, rotate it. Adding an ignore rule does not remove earlier commits.

4. Once the staged list is correct and free of private files, create the commit.

```bat
git commit -m "Add FoodHub ordering and donation app with Express and PostgreSQL"
```

Use a separate repository for this version if the original PHP project needs to stay available. Review visibility and the destination before pushing. There is no remote or deployment configuration in this project.
