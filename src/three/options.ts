/** Where the worker and the data files come from, when not from the package itself. */
export interface WorkshopOptions {
  /** Address of a folder with the files of `humanbuilder3d/data`, when they are served from somewhere else. */
  base?: string | URL
  /** Makes the worker yourself, for pages that only allow workers from an address of their own. The file is `humanbuilder3d/worker`. It is called more than once, and must make a new worker each time. */
  worker?: () => Worker
}
