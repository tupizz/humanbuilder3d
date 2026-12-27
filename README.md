# Gente 3D

A TypeScript library that makes 3D people for three.js, in the browser.
You give it a seed, and optionally height, weight, age, sex, face and hair. It gives back a whole person who stands, walks, looks around and blinks.
*Gente* is the everyday Brazilian word for people.

![Four people made by the library, their faces above and their whole bodies below](docs/people.jpg)

The page in this repository is the showcase. It opens in English, with a button for Portuguese.

```sh
npm install
npm run dev       # the page
npm run check     # types and tests
```

Today it makes adults from 18 to 90. Children, carrying things and crowds are planned, and no phone has been measured yet.

- [The plan](docs/plano.md)
- [The contract](docs/contract.md): how the parts fit together, and what may be used
- [Sources](docs/SOURCES.md): every published number the code relies on

The shape of the body is learned from [MHR](docs/licences/mhr.txt) (Meta) and the shape of the head from [GNM Head](docs/licences/gnm-head.txt) (Google), both under Apache 2.0. No generated person copies a real one.
