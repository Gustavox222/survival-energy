# Cenário 3D da favela (hero do site)

O site usa só dois arquivos daqui: `models/favela.glb` (cenário comprimido, ~5,6 MB) e `models/favela.json`
(paradas da câmera, caminhos, pontos clicáveis, luzes e pipas). O resto desta pasta serve para gerar os dois de novo.

1. **Texturas desenhadas** (`3d/atlas.js`): cartazes da campanha, roupas do varal, grafites, janelas, pipas e cidade.
   Roda num navegador sem interface e grava os PNG em `3d/src/`.
2. **Texturas de material** (`3d/src/*_Color.jpg`, `*_Normal.jpg`): ambientCG, CC0 — Asphalt031, Bricks088,
   Concrete034, Concrete036, CorrugatedSteel005, PaintedPlaster015, PaintedPlaster016, Road008B (versões 2K).
3. **Blender 5.3**: `blender -b --factory-startup -P 3d/favela.py` gera `3d/build/favela.raw.glb` (~22 MB, com a
   oclusão de ambiente calculada no Cycles e gravada nas cores dos vértices) e `models/favela.json`.
   Com `-- render` também renderiza prévias em Cycles (`-- quick` mais rápidas, `-- stops` uma por parada).
4. **Compressão**: `npx gltfpack@1.3 -i 3d/build/favela.raw.glb -o models/favela.glb -cc -kn -km -vp 15 -vt 16`.
5. **Código do 3D**: `js/src/favela3d.js` → `npx esbuild js/src/favela3d.js --bundle --minify --format=iife --target=es2020 --outfile=js/favela3d.min.js`
   (com `three@0.187` instalado). Depois troque o `?v=` em `index.html` e a constante `VERSION` em `js/src/favela3d.js`.

`3d/src/`, `3d/build/` e as prévias `3d/render_*.png` ficam fora do site publicado (`.gitignore`).
