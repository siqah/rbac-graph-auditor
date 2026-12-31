# Policy ingest formats

[Back to README](../README.md)

Upload through the Snapshots page or the ingest endpoint (`POST /api/workspaces/{workspaceId}/snapshots`). Format is detected from the explicit `format` hint (`json`, `csv`, or `pdf`), then the file extension, then the content type. Files must be at most 5 MB; JSON and CSV files must be UTF-8.

## JSON

```json
{
  "nodes": [
    { "id": "user:alice", "type": "USER", "label": "Alice", "sensitivity": "LOW" },
    { "id": "role:admin", "type": "ROLE", "label": "Administrator", "sensitivity": "CRITICAL" },
    { "id": "resource:billing-db", "type": "RESOURCE", "label": "Billing DB", "sensitivity": "CRITICAL" }
  ],
  "edges": [
    { "source": "user:alice", "target": "role:admin", "type": "ASSUMES" },
    { "source": "role:admin", "target": "resource:billing-db", "type": "CAN_ADMIN" }
  ]
}
```

- Accepted aliases: `externalId` for `id`, `nodeType` for `type`, `from`/`to` for `source`/`target`, and `edgeType` for edge `type`.
- Node types are inferred from id prefixes (`user:`, `group:` or `team:`, `role:`, `policy:`, `resource:` or `res:`) when omitted.
- `sensitivity` defaults to `LOW` and `label` defaults to the id.

## CSV

Edge-centric with required columns `source`, `target`, and `edge_type`, plus optional node columns `source_type`, `source_sensitivity`, `source_label`, `target_type`, `target_sensitivity`, and `target_label`.

```csv
source,target,edge_type,source_label,source_sensitivity,target_label,target_sensitivity
user:alice,role:admin,ASSUMES,Alice,LOW,Administrator,CRITICAL
role:admin,resource:billing-db,CAN_ADMIN,Administrator,CRITICAL,Billing DB,CRITICAL
```

Quoted fields are supported and a UTF-8 BOM is tolerated. Conflicting node types across rows are rejected.

## PDF

Text-based PDFs containing either a JSON graph export or edge-centric CSV text are supported. The text layer is extracted with Apache PDFBox and then parsed by the JSON or CSV rules above. For JSON, page headers/footers outside the outermost `{ ... }` object are ignored, line breaks and spaces between JSON tokens are removed, and wrapped whitespace inside string values is collapsed to single spaces (for example `"Diego\nAlvarez"` becomes `"Diego Alvarez"`). CSV content in a PDF must contain the same header row and comma-separated rows as a CSV upload.

Scanned or image-only PDFs have no text layer and are rejected, as are password-protected, malformed, or non-PDF files. PDFs may contain at most 10 million extracted characters.

## Enumerations and limits

- **Node types:** `USER`, `GROUP`, `ROLE`, `POLICY`, `RESOURCE`
- **Edge types:** `MEMBER_OF`, `ASSUMES`, `GRANTS`, `CAN_READ`, `CAN_WRITE`, `CAN_DELETE`, `CAN_ADMIN`
- **Sensitivities:** `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- **Limits:** 5 MB upload, 2,000 nodes, 8,000 edges, 160-character external ids (no whitespace or control characters), and 200-character labels

## Normalization and validation

- Endpoints referenced by an edge but not declared in the upload are created from their id prefix with `LOW` sensitivity and reported as warnings.
- Duplicate edges are skipped with a warning instead of being merged silently.
- An undeclared endpoint whose type cannot be inferred is an error and rejects the upload.
- Invalid JSON, CSV conflicts, missing required columns, malformed rows, and unreadable, scanned, or encrypted PDFs fail with `400` and an explanatory message; the UI shows the error inline and never creates a snapshot.
- A request exceeding the multipart ceiling fails with `413`.
