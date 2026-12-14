// The guide that goes into every exported book, next to index.html. Readers
// of it are people who just downloaded a .zip, not developers, so it is plain
// text that opens anywhere with a double-click.

export const PUBLISH_GUIDE_PATH = 'HOW-TO-PUBLISH.txt'

export function generatePublishGuide(slug: string, hasMusic: boolean): string {
  const folders = hasMusic ? 'the images, lib and audio folders' : 'the images and lib folders'
  const neocitiesMusic = hasMusic
    ? `\n\nThe free plan accepts JPEG, HTML, CSS and JS files. MP3 music may need\na paid plan; without it the book works, just silently.`
    : ''
  return `HOW TO PUBLISH YOUR PHOTO BOOK
==============================

This folder is a complete website. Put it online with any service that
hosts static files, and share the link it gives you.

Before you start:

  * Unzip the download first. Every service below wants the unzipped
    folder (or the files inside it), not the .zip itself.
  * Keep the files together. index.html needs these next to it,
    with the same names: ${folders}.
  * index.html must sit at the top level of what you upload, not inside
    another folder.
  * This file is not part of the book. You can delete it before
    uploading, or leave it; it does no harm.

To look at the book on your own computer, double-click index.html.


OPTION 1: NETLIFY DROP (easiest, about a minute)
------------------------------------------------

  1. Go to https://app.netlify.com/drop
  2. Drag the unzipped folder onto the page.
  3. Netlify gives you a link such as https://random-name.netlify.app

Without an account the site is removed after an hour. Sign up (free)
and claim the site to keep it, and to rename it under Site
configuration > Change site name.

To update the book later: export again, open the site in Netlify, go
to Deploys and drag the new folder onto the drop area there.


OPTION 2: CLOUDFLARE PAGES (free, no time limit)
------------------------------------------------

  1. Sign up or log in at https://dash.cloudflare.com
  2. Open Workers & Pages, choose Create, then the Pages tab and
     "Upload assets" (Cloudflare sometimes calls it "Drag and drop
     your files").
  3. Give the project a name, for example ${slug}
  4. Drag the unzipped folder onto the page and choose Deploy site.
  5. Your book is at https://${slug}.pages.dev
     (or whichever name you chose).

To update it: open the project, choose Create deployment, and upload
the new folder.


OPTION 3: GITHUB PAGES (free, good if you already use GitHub)
-------------------------------------------------------------

  1. Sign up or log in at https://github.com
  2. Create a new repository (the + menu > New repository), for example
     ${slug}
     It must be Public on a free account. Choose Create.
  3. On the new repository's page, click "uploading an existing file".
  4. Open the unzipped folder, select everything INSIDE it (index.html
     and ${folders}) and drag it onto the page.
     Do not drag the folder itself, or index.html ends up one level too
     deep. Then choose Commit changes.
  5. Go to Settings > Pages. Under "Build and deployment", set Source to
     "Deploy from a branch", Branch to "main" and folder "/ (root)",
     then Save.
  6. After a minute or two the page shows your link:
     https://YOUR-USERNAME.github.io/${slug}/

Notes:
  * The web uploader takes at most 100 files at a time. A book with
    many photos may need several rounds: upload index.html and the other
    folders first, then the photos in images/optimized in batches.
    Or use GitHub Desktop (https://desktop.github.com), which has no
    such limit.
  * Everything in a public repository can be seen by anyone, including
    the photos, even if you never share the link.


OPTION 4: NEOCITIES (free, simple file manager)
-----------------------------------------------

  1. Sign up at https://neocities.org
  2. On your dashboard, delete the sample index.html Neocities created.
  3. Drag the files and folders from INSIDE the unzipped folder onto
     the dashboard.
  4. Your book is at https://YOUR-SITE-NAME.neocities.org${neocitiesMusic}


OPTION 5: YOUR OWN WEBSITE OR WEB HOST
--------------------------------------

Upload the contents of this folder over FTP, SFTP or your host's file
manager, into the folder you want the book to appear at, for example
public_html/${slug}/. The book then opens at
https://your-domain/${slug}/

No server software, database or build step is needed: these are plain
files.


ABOUT PRIVACY
-------------

Anyone who has the link can see the book. Services may also list or
index public sites. If the book is private, share the link only with
people you trust, and prefer a host that lets you add a password (for
example Netlify's paid plans or Cloudflare Access).
`
}
