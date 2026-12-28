# Serve the files from another address

Besides its code, the library loads five files when `People.create` runs:

| File | Size | What it is |
| --- | --- | --- |
| `dist/worker.js` | 1.1 MB | Makes the people, outside the thread of the page |
| `dist/data/*.bin`, four files | 6 MB | The shapes of the body and the head |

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

The library calls this function again when it needs a second worker, so return a new one each time.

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
