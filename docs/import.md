# Import file

`import` replaces the sections of one book with those in a JSON file. Use it when the
outline of a PDF is missing or wrong:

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
      ]
    }
  ]
}
```

- `pageCount` and `page` count the pages of the PDF from 1. They are not the page
  numbers printed in the book.
- `pageFraction` is optional: how far down the page the section starts, from 0 to 1.
- `sections` inside a section is optional and can be nested further.
- List everything in reading order.

Sections with the same title in the same chapter keep their mark and note. The import
fails without changing anything if a section with a note would disappear. Reload the
book in the browser afterwards.

Exercises can't be imported yet.
