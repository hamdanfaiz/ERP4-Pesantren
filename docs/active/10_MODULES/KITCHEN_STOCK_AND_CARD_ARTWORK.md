# Kitchen, Facilities, and card artwork

## Inventory ownership

Kitchen manages food and kitchen consumables. Facilities retains equipment and housekeeping supplies. The two workspaces use separate inventory scopes and permissions, while preserving existing stock movements and identifiers.

The migration classifies existing recipe ingredients as Kitchen. It stops if an ingredient has an open Facilities procurement request. Review and resolve that request before applying the migration. Completed procurement history remains intact. Other existing items remain in Facilities until an authorized administrator selects **Kitchen → Stok Bahan → Pindahkan bahan dari Facilities**. Review each item before transferring its entire balance. Equipment should remain in Facilities.

The transfer form shows the current category and requires explicit confirmation that the selected item is a kitchen consumable. Changing the selection resets confirmation. The API rejects transfers without this classification. Existing items are never classified by their names alone.

**Kitchen → Kebutuhan Bahan** aggregates planned menus within the selected dates. It shows required quantities, current stock, shortages and the contributing plans. Calculations use the same whole-recipe batches as production. Produced and cancelled plans are excluded because current stock already reflects recorded production. Missing stock or recipe details are flagged for review. This report does not reserve or move stock.

Kitchen and Facilities share the existing category and unit reference catalog and inventory numbering series. Transfers require permissions for both workspaces and create an audit event. Open procurement prevents transfer. No migration or live transfer is performed by the application build.

## Uploaded card artwork

Student and alumni card print previews support PNG/JPEG artwork up to 5 MB. Use a landscape design with the 85.6 × 54 mm card aspect ratio. Position and size each field in percentages, and choose text colors in the preview. Names and numbers remain visible and come from the recorded system identity.

Authorized users can save artwork and field placement as a versioned design. Print history stores placement and the SHA-256 fingerprint of the original artwork. Reprints use the saved design when available. Older prints can require the original artwork file. Photos stay in the browser session and are not retained. Built-in green and blue designs remain available.

The student, alumni and wallet card dialogs offer A4 and Letter portrait sheets, with configurable margins and spacing. The preview calculates the number of 85.6 × 54 mm cards per sheet and separates batches into pages. The settings apply to the current print or reprint. Use the printer's actual-size setting and check a test sheet before printing a batch.
