-- Additive performance indexes for document list/folder filtering and
-- attachment lookups (zero downtime, no schema/permission changes).

create index if not exists idx_document_attachments_user_doc_created
  on public.document_attachments (user_id, document_id, created_at desc);

create index if not exists idx_documents_user_folder_created
  on public.documents (user_id, folder_id, created_at desc)
  where deleted_at is null;
