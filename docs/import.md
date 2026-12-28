# Import file

`import` replaces the sections and exercises of one book with those in a JSON file. Use
it when the outline of a PDF is missing or wrong, and to add exercises:

```sh
cargo run -- import "C:\Textbooks\book.pdf" sections.json
```

```json
{
  "pageCount": 466,
  "sections": [
    {
      "title": "1 Untyped lambda calculus",
      "page": 31,
      "sections": [
        { "title": "1.1 Input-output behaviour", "page": 31, "pageFraction": 0.4 },
        { "title": "1.2 The essence of functions", "page": 32 }
      ],
      "exercises": [
        { "title": "1.1", "page": 45 },
        { "title": "1.2", "page": 45, "pageFraction": 0.6 }
      ]
    }
  ]
}
```

- `pageCount` and `page` count the pages of the PDF from 1. They are not the page
  numbers printed in the book.
- `pageFraction` is optional: how far down the page the section or exercise
  starts, from 0 to 1.
- `sections` inside a section is optional and can be nested further.
- `exercises` is optional in every section. Titles must differ within a section. Leaving
  the field out keeps the exercises the section already has, and `[]` removes them.
- List everything in reading order.

Sections with the same title in the same chapter keep their mark and note. Exercises
with the same title in the same section keep their mark. Deleting a section deletes its
exercises. The import
fails without changing anything if a section with a note would disappear. Reload the
book in the browser afterwards.
