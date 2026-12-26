# Website fixes (handsfreesoccer.com)

`seo-fixes.patch` is for the `handsfreesoccer/web-new` repository. It is not live yet.

It adds robots.txt, sitemap.xml, llms.txt and business details for search engines, and sends /contact to /contact-us.

Apply it in a `web-new` checkout with:

    git am seo-fixes.patch

It was made on commit 66a0830 (October 2026). The live website is newer than that commit, so apply it to the live version's code. Publishing the October code would erase newer pages.

Still to do in the live code: change the address "3342 FM 1827" to "3342 FM 1827 Ste 3D" in the footer and on the contact page.
