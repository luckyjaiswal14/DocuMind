const fs = require('fs');

let content = fs.readFileSync('server/db.ts', 'utf-8');

// Update saveDocument
const newSaveDocument = `
    let mime = 'text/plain';
    if (doc.file_type === 'pdf') mime = 'application/pdf';
    else if (doc.file_type === 'docx') mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (doc.file_type === 'md') mime = 'text/markdown';

    let dbStatus = 'PROCESSING';
    if (doc.processing_status === 'failed') dbStatus = 'FAILED';
    else if (doc.processing_status === 'uploading') dbStatus = 'UPLOADING';
    else if (doc.processing_status === 'ready') dbStatus = 'READY';

    const { error } = await sb.from('documents').upsert([{
      id: doc.id,
      workspace_id: doc.workspace_id,
      user_id: user.id,
      filename: doc.name,
      storage_path: \`documents/\${doc.id}/\${doc.name}\`,
      mime_type: mime,
      file_size: doc.file_size || 1024,
      page_count: doc.page_count || 1,
      status: dbStatus,
      error_message: doc.processing_error || null
    }]);
`;

content = content.replace(/const statusMap[\s\S]*?processing_error: doc.processing_error\n    \}\]\);/m, newSaveDocument.trim());

// Update updateDocumentStatus
const newUpdateStatus = `
    let dbStatus = 'PROCESSING';
    if (status === 'failed') dbStatus = 'FAILED';
    else if (status === 'uploading') dbStatus = 'UPLOADING';
    else if (status === 'ready') dbStatus = 'READY';

    await sb.from('documents').update({ status: dbStatus, error_message: errorMsg || null }).eq('id', docId);
`;
content = content.replace(/await sb.from\('documents'\).update\(\{ processing_status: status, processing_error: errorMsg \|\| null \}\).eq\('id', docId\);/m, newUpdateStatus.trim());

// Update mapDbDoc
const newMapDbDoc = `
  private mapDbDoc(row: any): DocumentItem {
    let fileType: 'pdf' | 'docx' | 'txt' | 'md' = 'txt';
    const name = row.filename || row.name || 'Untitled Document';
    const ext = name.split('.').pop()?.toLowerCase() || '';
    if (['pdf', 'docx', 'txt', 'md'].includes(ext)) {
      fileType = ext as any;
    } else if (row.mime_type === 'application/pdf') {
      fileType = 'pdf';
    } else if (row.mime_type?.includes('word')) {
      fileType = 'docx';
    } else if (row.mime_type?.includes('markdown')) {
      fileType = 'md';
    }

    let status = 'ready';
    if (row.status === 'FAILED') status = 'failed';
    else if (row.status === 'UPLOADING') status = 'uploading';
    else if (row.status === 'PROCESSING') status = 'analyzing';

    return {
      id: row.id,
      workspace_id: row.workspace_id,
      name: name,
      file_type: fileType,
      file_size: Number(row.file_size) || 0,
      page_count: Number(row.page_count) || 1,
      word_count: 0,
      processing_status: status as any,
      processing_error: row.error_message || null,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
`;
content = content.replace(/private mapDbDoc\([\s\S]*?updated_at\n    \};\n  \}/m, newMapDbDoc.trim());

fs.writeFileSync('server/db.ts', content);
