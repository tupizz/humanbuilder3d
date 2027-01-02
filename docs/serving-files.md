# Serve the files from another address

Besides its code, the library loads these files:

| File | Size | What it is |
| --- | --- | --- |
| `dist/worker.js` | 1.3 MB | Makes the people, outside the thread of the page |
| `dist/data/*.bin`, five files | 6 MB | The shapes of the body and the head |
| `dist/data/gait.json`, `run.json` and `steps.json` | 221 kB | How people walk, run, start and stop |
| `dist/data/stairs.json` | 22 kB | How they climb and descend stairs |
| `dist/data/acts.json` | 67 kB | How they crouch and get up |
| `dist/data/wave.json` | 15.7 kB | Waving |
| `dist/data/talk.json` | 106.6 kB | Talking and listening |
| `dist/data/point.json` | 1.3 kB | Pointing |

`People.create` loads the worker, body and head shapes, walking, running, starts and stops.
Stairs, crouching and each gesture load on the first order that needs the file.
To preload one, pass `'stairs'`, `'crouch'`, `'wave'`, `'talk'` or `'point'` to `people.bring`.
`people.bring('gesture')` loads all three gestures together.

Vite and Next.js find them by themselves and put them in your build.
A build by Vite holds the worker twice. The browser loads one of the two: the other is for a library that comes from another address.
Read on if your build tool does not find them, or if the files should come from a CDN.

## Data from a folder of yours

Copy the folder `node_modules/humanbuilder3d/dist/data` to where your site serves files, for example `public/data`.
Then say where it is:

```ts
const people = await People.create({ renderer, camera, base: '/data/' })
```

`base` can also be a whole address, such as `https://cdn.example.com/humanbuilder3d/`.
That server must then send the header `Access-Control-Allow-Origin`.

Copy the folder again when you update the library, because code and data belong together.
A file whose content changes gets another number in its name, such as `head-2.bin` after `head-1.bin`, so a cache never gives an old file to new code.
Copy the new files beside the old ones, and pages that are still open with the version before go on working.
Without the new file `People.create` fails with `head-2.bin was not found` and says to copy the folder again.

## A worker from a folder of yours

Copy `node_modules/humanbuilder3d/dist/worker.js` to your public folder and make the worker yourself:

```ts
const people = await People.create({
  renderer,
  camera,
  base: '/data/',
  worker: () => new Worker('/worker.js', { type: 'module' }),
})
```

The library calls this function two or three times, because it works on several threads, so return a new worker each time.

Copy `worker.js` again too when you update the library.
If browsers or a CDN keep files for long, give it a new address with each version, such as `/worker.js?v=2`.

## The library itself from a CDN

The import map of [examples/html](../examples/html) can point at another server.
Browsers refuse a worker from another address, so the library then starts it through a `blob:` address.
The other server must send `Access-Control-Allow-Origin` for the code, the worker and the data.

## Content-Security-Policy

If your site sends this header, it has to allow the worker and the data:

| Where the files are | `worker-src` | `connect-src` |
| --- | --- | --- |
| On your own site | `'self'` | `'self'` |
| On another server | `blob:` and that server | that server |

`script-src` needs that server as well when the code comes from it.
