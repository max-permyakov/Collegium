# DOOM · Freedoom

Играбельная сборка DOOM для раздела «Игры».

## Что лежит в папке

| Файл | Назначение |
| --- | --- |
| `index.html` | Оболочка игры: стартовый экран, прогресс загрузки, подключение движка. |
| `index.js`, `index.wasm`, `index.data` | Движок Dwasm (WebAssembly-порт PrBoom+ / PrBoomX). |
| `freedoom1.wad.gz` | Игровые данные Freedoom Phase 1 (28 МБ WAD, сжатые gzip до ~10 МБ). |
| `LICENSE-DWASM-GPL-2.0.txt` | Лицензия движка Dwasm (GPL-2.0). |
| `LICENSE-FREEDOOM.txt` | Лицензия игровых данных Freedoom. |

`freedoom1.wad.gz` распаковывается в браузере через `DecompressionStream('gzip')` и
записывается в виртуальную файловую систему Emscripten как `/freedoom1.wad`.
Так не нужно хранить несжатые 28 МБ и настраивать `Content-Encoding: gzip` на сервере.

## Источники

- Движок: [GMH-Code/Dwasm](https://github.com/GMH-Code/Dwasm) (GPL-2.0).
  Собранные файлы взяты из [Burhan-Q/fo-doom](https://github.com/Burhan-Q/fo-doom) —
  там лежит неизменённая сборка Dwasm, доступная без медленного зеркала.
- Игровые данные: [Freedoom](https://freedoom.github.io/) Phase 1,
  WAD взят из [robault/skilldoom](https://github.com/robault/skilldoom).
- Оригинальные файлы DOOM (shareware или коммерческие) не распространяются.

## Как обновить

1. Заменить `index.js`, `index.wasm`, `index.data` новой сборкой Dwasm.
2. Пересобрать WAD: `node -e "const z=require('zlib'),f=require('fs');f.writeFileSync('freedoom1.wad.gz',z.gzipSync(f.readFileSync('freedoom1.wad'),{level:9}))"`.
3. Проверить, что `index.js` по-прежнему читает аргументы из `Module.arguments`
   и создаёт canvas с `id="canvas"`.

## Особенности интеграции

- Игра открывается в `<iframe src="/games/doom/index.html">` на странице `/games/doom`.
- Service worker (`src/sw.ts`) исключает `/games/doom/` из навигационного fallback,
  иначе вместо `index.html` движка отдавался бы SPA-шелл.
- Звук и захват мыши включаются после клика внутри iframe — этого требует браузер.
- Сохранения движка живут в памяти вкладки и пропадают при перезагрузке страницы.
