#!/bin/bash
# Recopie l'interface de la version web dans l'app iPhone.
# Usage : ios/synchroniser.sh CHEMIN/VERS/permis   (le dossier « permis » de la branche gh-pages)
set -euo pipefail
source="${1:?Donne le dossier de la version web}"
ici="$(cd "$(dirname "$0")" && pwd)"
test -f "$source/index.html"
rm -rf "$ici/web"; mkdir -p "$ici/web"
# sans voix/ : l'iPhone reconnaît la parole lui-même ; sans sw.js ni manifeste : réservés au web
(cd "$source" && tar cf - --exclude=./voix --exclude=./sw.js --exclude=./manifest.webmanifest .) | tar xf - -C "$ici/web"
cp "$ici/natif.js" "$ici/web/natif.js"
perl -0pi -e 's{\s*<link rel="manifest"[^>]*>}{}; s{<script src="app\.js"></script>}{<script src="natif.js"></script>\n<script src="app.js"></script>}' "$ici/web/index.html"
grep -q 'src="natif.js"' "$ici/web/index.html"
