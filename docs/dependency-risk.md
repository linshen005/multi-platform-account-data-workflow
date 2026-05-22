# Dependency Risk

The `xlsx` dependency is used only to read the local trusted `账号模板.xlsx` file in v1 of this demo.

Do not feed untrusted Excel files into this workflow.

Revisit the library choice before accepting external uploads or direct Feishu/Word ingestion.
