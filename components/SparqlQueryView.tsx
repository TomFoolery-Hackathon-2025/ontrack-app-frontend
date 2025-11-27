import React, { useState } from 'react';
import { executeCustomQuery } from '../services/sparqlService';
import { SparqlResponse } from '../types';

const DEFAULT_QUERY = `PREFIX ex: <http://example.org/gtfs-de/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

SELECT ?subject ?predicate ?object
WHERE {
  ?subject ?predicate ?object
}
LIMIT 10`;

const SparqlQueryView: React.FC = () => {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [results, setResults] = useState<SparqlResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRunQuery = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await executeCustomQuery(query);
      setResults(data);
    } catch (err: any) {
      setError(err.message || 'An unknown error occurred');
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full h-full bg-slate-900 text-slate-200 p-6 overflow-y-auto">
      <h1 className="text-3xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-teal-400">
        SPARQL Query Editor
      </h1>

      <div className="flex flex-col h-[calc(100vh-150px)] gap-4">
        {/* Editor Section */}
        <div className="flex-1 bg-slate-800 rounded-xl border border-slate-700 p-4 flex flex-col">
          <label className="text-sm text-slate-400 mb-2 font-semibold">Query</label>
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 w-full bg-slate-900 border border-slate-700 rounded-lg p-4 font-mono text-sm text-blue-300 focus:outline-none focus:border-blue-500 resize-none"
            spellCheck={false}
          />
          <div className="mt-4 flex justify-end">
            <button
              onClick={handleRunQuery}
              disabled={loading}
              className={`px-6 py-2 rounded-lg font-bold text-white transition-all
                ${loading 
                  ? 'bg-slate-600 cursor-not-allowed' 
                  : 'bg-blue-600 hover:bg-blue-500 shadow-lg hover:shadow-blue-500/25'
                }`}
            >
              {loading ? 'Running...' : 'Execute Query'}
            </button>
          </div>
        </div>

        {/* Results Section */}
        <div className="flex-1 bg-slate-800 rounded-xl border border-slate-700 p-4 flex flex-col overflow-hidden">
          <label className="text-sm text-slate-400 mb-2 font-semibold">Results</label>
          
          {error && (
            <div className="p-4 bg-red-900/20 border border-red-800 rounded-lg text-red-400 font-mono text-sm">
              Error: {error}
            </div>
          )}

          {results && (
            <div className="flex-1 overflow-auto custom-scrollbar bg-slate-900 rounded-lg border border-slate-700">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-800 sticky top-0">
                  <tr>
                    {results.head.vars.map((v) => (
                      <th key={v} className="p-3 text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-700">
                        {v}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {results.results.bindings.map((binding, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/50 transition-colors">
                      {results.head.vars.map((v) => (
                        <td key={v} className="p-3 text-sm text-slate-300 font-mono whitespace-pre-wrap break-all">
                          {binding[v]?.value || <span className="text-slate-600 italic">null</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {results.results.bindings.length === 0 && (
                <div className="p-8 text-center text-slate-500 italic">
                  No results found
                </div>
              )}
            </div>
          )}
          
          {!results && !error && (
            <div className="flex-1 flex items-center justify-center text-slate-600 italic">
              Run a query to see results
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SparqlQueryView;
