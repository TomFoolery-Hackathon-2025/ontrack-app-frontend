import React, { useState, useEffect } from 'react';
import { Station, Journey } from '../types';
import { searchStations } from '../services/sparqlService';
import { fetchJourneys } from '../services/journeyService';

const JourneyPlanner: React.FC = () => {
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [fromStation, setFromStation] = useState<Station | null>(null);
  const [toStation, setToStation] = useState<Station | null>(null);
  const [fromSuggestions, setFromSuggestions] = useState<Station[]>([]);
  const [toSuggestions, setToSuggestions] = useState<Station[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounce search for stations
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (fromQuery.length >= 2 && !fromStation) {
        const results = await searchStations(fromQuery);
        setFromSuggestions(results);
      } else {
        setFromSuggestions([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [fromQuery, fromStation]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (toQuery.length >= 2 && !toStation) {
        const results = await searchStations(toQuery);
        setToSuggestions(results);
      } else {
        setToSuggestions([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [toQuery, toStation]);

  const handleSelectFrom = (station: Station) => {
    setFromStation(station);
    setFromQuery(station.name);
    setFromSuggestions([]);
  };

  const handleSelectTo = (station: Station) => {
    setToStation(station);
    setToQuery(station.name);
    setToSuggestions([]);
  };

  const handleSearch = async () => {
    if (!fromStation || !toStation) return;
    
    setLoading(true);
    setError(null);
    setJourneys([]);

    try {
      const results = await fetchJourneys(fromStation.id, toStation.id);
      setJourneys(results);
    } catch (err) {
      setError('Failed to fetch journeys. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (isoString: string) => {
    return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDuration = (start: string, end: string) => {
    const diff = new Date(end).getTime() - new Date(start).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}min`;
  };

  return (
    <div className="w-full h-full bg-slate-900 text-slate-200 p-6 overflow-y-auto">
      <h1 className="text-3xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-teal-400">
        Journey Planner
      </h1>

      <div className="flex flex-col gap-6 max-w-2xl mx-auto">
        {/* Search Form */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6 shadow-lg">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative">
            
            {/* From Input */}
            <div className="relative">
              <label className="text-sm text-slate-400 font-semibold mb-1 block">From</label>
              <input
                type="text"
                value={fromQuery}
                onChange={(e) => {
                    setFromQuery(e.target.value);
                    setFromStation(null); // Reset selection on edit
                }}
                placeholder="Station name..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none"
              />
              {fromSuggestions.length > 0 && (
                <ul className="absolute z-50 left-0 right-0 mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                  {fromSuggestions.map(s => (
                    <li 
                        key={s.uri} 
                        onClick={() => handleSelectFrom(s)}
                        className="p-3 hover:bg-slate-700 cursor-pointer text-sm border-b border-slate-700/50 last:border-0"
                    >
                        {s.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* To Input */}
            <div className="relative">
              <label className="text-sm text-slate-400 font-semibold mb-1 block">To</label>
              <input
                type="text"
                value={toQuery}
                onChange={(e) => {
                    setToQuery(e.target.value);
                    setToStation(null);
                }}
                placeholder="Station name..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none"
              />
               {toSuggestions.length > 0 && (
                <ul className="absolute z-50 left-0 right-0 mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                  {toSuggestions.map(s => (
                    <li 
                        key={s.uri} 
                        onClick={() => handleSelectTo(s)}
                        className="p-3 hover:bg-slate-700 cursor-pointer text-sm border-b border-slate-700/50 last:border-0"
                    >
                        {s.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <button
            onClick={handleSearch}
            disabled={loading || !fromStation || !toStation}
            className={`mt-6 w-full py-3 rounded-lg font-bold text-white transition-all
                ${loading || !fromStation || !toStation
                  ? 'bg-slate-700 text-slate-500 cursor-not-allowed' 
                  : 'bg-gradient-to-r from-blue-600 to-teal-600 hover:shadow-lg hover:scale-[1.02]'
                }`}
          >
            {loading ? 'Searching...' : 'Find Connections'}
          </button>
        </div>

        {/* Error Message */}
        {error && (
            <div className="p-4 bg-red-900/20 border border-red-800 rounded-lg text-red-400 text-center">
                {error}
            </div>
        )}

        {/* Results List */}
        <div className="space-y-4">
            {journeys.map((journey, idx) => {
                const firstLeg = journey.legs[0];
                const lastLeg = journey.legs[journey.legs.length - 1];
                const startTime = firstLeg.departure;
                const endTime = lastLeg.arrival;

                return (
                    <div key={idx} className="bg-slate-800 rounded-xl border border-slate-700 p-5 hover:border-blue-500/50 transition-colors">
                        <div className="flex justify-between items-center mb-4">
                            <div>
                                <div className="text-xl font-bold text-white">
                                    {formatTime(startTime)} <span className="text-slate-500 mx-2">→</span> {formatTime(endTime)}
                                </div>
                                <div className="text-sm text-slate-400 mt-1">
                                    Duration: {formatDuration(startTime, endTime)} • {journey.legs.length - 1} Transfers
                                </div>
                            </div>
                            {journey.price && (
                                <div className="text-right">
                                    <div className="text-lg font-bold text-green-400">
                                        {journey.price.amount.toFixed(2)} {journey.price.currency}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Legs Timeline */}
                        <div className="relative pl-4 border-l-2 border-slate-700 space-y-6">
                            {journey.legs.map((leg, lIdx) => (
                                <div key={lIdx} className="relative">
                                    <div className="absolute -left-[21px] top-0 w-3 h-3 rounded-full bg-blue-500 border-2 border-slate-900"></div>
                                    <div className="mb-1">
                                        <span className="text-white font-semibold">{formatTime(leg.departure)}</span>
                                        <span className="text-slate-400 ml-2">{leg.origin.name}</span>
                                    </div>
                                    
                                    <div className="my-2 p-2 bg-slate-700/30 rounded border border-slate-700/50 text-sm flex items-center gap-2">
                                        <span className="px-2 py-0.5 bg-slate-600 rounded text-xs font-bold text-white">
                                            {leg.line?.productName || 'Transport'} {leg.line?.name}
                                        </span>
                                        <span className="text-slate-400 text-xs">
                                            to {leg.destination.name}
                                        </span>
                                    </div>

                                    {lIdx === journey.legs.length - 1 && (
                                        <div className="mt-1">
                                            <div className="absolute -left-[21px] bottom-0 w-3 h-3 rounded-full bg-teal-500 border-2 border-slate-900"></div>
                                            <span className="text-white font-semibold">{formatTime(leg.arrival)}</span>
                                            <span className="text-slate-400 ml-2">{leg.destination.name}</span>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}
        </div>
      </div>
    </div>
  );
};

export default JourneyPlanner;
