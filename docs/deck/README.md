# Finale deck

`build.py` writes `deck.html` from the app's data (`client/public/data`), so every figure matches the product. Run from this folder:

```
node shots.mjs      # optional: fresh screenshots; needs `npm run dev` running
python3 build.py    # deck.html
node render.mjs     # deck.pdf (1440 x 810) and prev-*.png previews
```

The two `.mjs` scripts use playwright-core with a local Chrome; set the paths at their top for your machine.
