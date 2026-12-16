# Выпуск @phenix1024/editor 0.6.0

## Подготовка

1. В ветке `release/0.6.0` замените `Unreleased` в CHANGELOG.md датой выпуска в формате YYYY-MM-DD. Версия в package.json уже установлена. Повторный `npm version` не нужен.
2. Зафиксируйте изменения и отправьте ветку. Откройте [PR в main](https://github.com/ophx/OphxEdit/compare/main...release/0.6.0?expand=1). Проверьте изменения и выполните слияние.
3. Для сборки используйте чистую рабочую копию итогового коммита main. Приведённые ниже команды рассчитаны на одну сессию Bash или Zsh. При любой ошибке остановитесь и выясните причину.

## Проверка перед публикацией

```sh
git switch main
git pull --ff-only origin main
git status --short
git log -1 --oneline
git ls-remote origin refs/tags/v0.6.0 refs/tags/0.6.0
npm whoami --registry=https://registry.npmjs.org/
npm view @phenix1024/editor versions dist-tags --json --registry=https://registry.npmjs.org/
```

Убедитесь, что рабочая копия чистая, HEAD соответствует результату слияния, оба тега отсутствуют и в npm ещё нет 0.6.0. Проверьте права на публикацию и текущий latest. Если latest новее 0.6.0, остановитесь, чтобы не откатить его.

```sh
release_commit=$(git rev-parse HEAD)
npm ci
npm test
npm run build
npm run test:dist
out=$(mktemp -d)
npm pack --ignore-scripts --pack-destination "$out" --json > "$out/pack.json"
archive="$out/phenix1024-editor-0.6.0.tgz"
tar -tzf "$archive"
npm publish "$archive" --dry-run --access public --tag latest --registry=https://registry.npmjs.org/
```

Проверьте наличие сборок, CSS, типов, README, CHANGELOG, LICENSE и руководств. Исключите исходники, карты исходного кода и демо. Используйте архив из `$out`, даже если в корне проекта есть одноимённый файл.

## Публикация вручную

Следующая команда публикует проверенный архив в публичном реестре. Убедитесь, что готовы выпустить именно эту версию.

```sh
npm publish "$archive" --access public --tag latest --registry=https://registry.npmjs.org/
```

Сравните локальную контрольную сумму с опубликованной и проверьте latest.

```sh
node -p "require('$out/pack.json')[0].integrity"
npm view @phenix1024/editor@0.6.0 dist.integrity --registry=https://registry.npmjs.org/
npm view @phenix1024/editor dist-tags.latest --registry=https://registry.npmjs.org/
```

Если связь прервалась, сначала проверьте версию и контрольную сумму в реестре. При совпадении продолжайте с тега. При расхождении остановитесь и проверьте содержимое опубликованного пакета.

## GitHub

После проверки npm создайте тег на коммите, из которого собран архив.

```sh
git tag -a v0.6.0 "$release_commit" -m "OPHX Editor 0.6.0"
git push origin refs/tags/v0.6.0
```

Если тег уже создан, сверьте его с `$release_commit` перед продолжением. Не перемещайте опубликованный тег.

В [форме GitHub Release](https://github.com/ophx/OphxEdit/releases/new) выберите существующий тег `v0.6.0`, укажите заголовок **OPHX Editor 0.6.0** и вставьте [текст выпуска](./release-notes-0.6.0.md).
