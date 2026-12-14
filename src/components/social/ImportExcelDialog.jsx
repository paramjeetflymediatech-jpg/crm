'use client';

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Upload, FileSpreadsheet, Loader2, AlertCircle } from 'lucide-react';
import { apiFetch } from '@/lib/clientApi';
import { showSuccess } from '@/lib/sweetalert';

export default function ImportExcelDialog({ open, onOpenChange, companyId = null, onImported }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg('Please select an .xlsx Excel file to import.');
      return;
    }

    setUploading(true);
    setErrorMsg('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (companyId) formData.append('companyId', String(companyId));

      const res = await apiFetch('/api/social/import', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'Import failed.');
        return;
      }

      showSuccess(
        'Historical Data Imported',
        `Imported ${data.importedPosts} post metric record(s) across ${data.sheetsProcessed} sheet(s) into the CRM database.`
      );
      setFile(null);
      onOpenChange(false);
      if (onImported) onImported();
    } catch (err) {
      setErrorMsg(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-slate-200 bg-white text-slate-800 sm:max-w-md rounded-xl shadow-2xl p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            Import Historical Excel Data
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            One-time migration of your historical social media Excel workbook (.xlsx) into the CRM database so past months are preserved alongside automated API syncs.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-5 text-center space-y-2">
            <Upload className="h-7 w-7 text-slate-400 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              {file ? file.name : 'Choose a .xlsx file (e.g. Grover 2.xlsx or CRM export)'}
            </p>
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setErrorMsg('');
              }}
              className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
            />
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-slate-100">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-xs text-slate-500">
              Cancel
            </Button>
            <Button type="submit" disabled={uploading || !file} className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs">
              {uploading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  Importing...
                </>
              ) : (
                'Import into CRM'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
