import React, { useEffect, useState } from 'react';
import { Route, Station, Departure } from '../types';
import { getDepartures } from '../services/realtimeService';

interface SidebarProps {
  routes: Route[];
  activeRoute: Route | null;
  onSelectRoute: (route: Route) => void;
  onReset: () => void;
  selectedStation: Station | null;
  stationRoutes?: Route[];
  currentView: 'map' | 'sparql' | 'journey';
  onViewChange: (view: 'map' | 'sparql' | 'journey') => void;
}

const Sidebar: React.FC<SidebarProps> = ({ 
  routes, 
  activeRoute, 
  onSelectRoute, 
  onReset,
  selectedStation,
  stationRoutes = [],
  currentView,
  onViewChange
}) => {
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [loadingDepartures, setLoadingDepartures] = useState(false);

  useEffect(() => {
    if (selectedStation) {
        setLoadingDepartures(true);
        getDepartures(selectedStation).then(deps => {
            setDepartures(deps);
            setLoadingDepartures(false);
        });

        // Auto-refresh every minute
        const interval = setInterval(() => {
            getDepartures(selectedStation).then(setDepartures);
        }, 60000);

        return () => clearInterval(interval);
    } else {
        setDepartures([]);
    }
  }, [selectedStation]);

  const formatTime = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getDelayColor = (delay: number) => {
    if (delay > 5) return 'text-red-500';
    if (delay > 0) return 'text-orange-400';
    return 'text-green-400';
  };

  return (
    <div className="absolute left-4 top-4 bottom-4 w-80 bg-slate-900/90 backdrop-blur-md border border-slate-700 rounded-xl flex flex-col shadow-2xl overflow-hidden z-10 transition-all">
      <div className="p-5 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-teal-400">
            TransGraph
        </h1>
        <p className="text-xs text-slate-400 mt-1">Knowledge Graph Dashboard</p>
        
        {/* Navigation Tabs */}
        <div className="flex mt-4 bg-slate-800 rounded-lg p-1 border border-slate-700 gap-1">
            <button 
                onClick={() => onViewChange('map')}
                className={`flex-1 py-1.5 text-[10px] font-bold rounded-md transition-all ${
                    currentView === 'map' 
                    ? 'bg-blue-600 text-white shadow-sm' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                }`}
            >
                Map
            </button>
            <button 
                onClick={() => onViewChange('journey')}
                className={`flex-1 py-1.5 text-[10px] font-bold rounded-md transition-all ${
                    currentView === 'journey' 
                    ? 'bg-purple-600 text-white shadow-sm' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                }`}
            >
                Journey
            </button>
            <button 
                onClick={() => onViewChange('sparql')}
                className={`flex-1 py-1.5 text-[10px] font-bold rounded-md transition-all ${
                    currentView === 'sparql' 
                    ? 'bg-teal-600 text-white shadow-sm' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                }`}
            >
                SPARQL
            </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        
        {/* Connection Status Mock */}
        <div className="flex items-center space-x-2 text-xs text-green-400 mb-4 bg-green-900/20 p-2 rounded border border-green-800">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
            <span>Connected to SPARQL Endpoint</span>
        </div>

        {selectedStation ? (
             <div className="bg-slate-800 p-4 rounded-lg border border-slate-600 mb-4 animate-fadeIn">
                <div className="flex justify-between items-start">
                    <h3 className="font-bold text-lg text-white">{selectedStation.name}</h3>
                    <button onClick={onReset} className="text-slate-400 hover:text-white">&times;</button>
                </div>
                <div className="mt-2 text-sm text-slate-300 grid grid-cols-2 gap-2">
                    <div>
                        <span className="text-slate-500 block text-xs">Lat</span>
                        {selectedStation.lat.toFixed(4)}
                    </div>
                    <div>
                        <span className="text-slate-500 block text-xs">Lng</span>
                        {selectedStation.lng.toFixed(4)}
                    </div>
                </div>
                
                {/* Station Routes */}
                <div className="mt-4 pt-3 border-t border-slate-700">
                    <p className="text-xs text-slate-400 mb-2">Routes at this station</p>
                    
                    {stationRoutes && stationRoutes.length > 0 ? (
                        Object.entries(
                            stationRoutes.reduce((acc, route) => {
                                const typeName = route.type || 'Other';
                                if (!acc[typeName]) acc[typeName] = [];
                                acc[typeName].push(route);
                                return acc;
                            }, {} as Record<string, Route[]>)
                        ).sort(([a], [b]) => a.localeCompare(b)).map(([type, typeRoutes]) => (
                            <div key={type} className="mb-3 last:mb-0">
                                <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                    {type}
                                </h4>
                                <div className="flex flex-wrap gap-2">
                                    {typeRoutes.map(route => (
                                        <button 
                                            key={route.uri}
                                            onClick={() => onSelectRoute(route)}
                                            className="px-2 py-1 rounded text-xs font-bold text-white hover:opacity-80 transition-opacity shadow-sm"
                                            style={{ backgroundColor: route.color || '#333', color: route.textColor || '#fff' }}
                                            title={route.name}
                                        >
                                            {route.shortName}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))
                    ) : (
                        <span className="text-xs text-slate-500">Loading routes...</span>
                    )}
                </div>

                {/* Real-time Departures */}
                <div className="mt-4 pt-3 border-t border-slate-700">
                    <div className="flex justify-between items-center mb-2">
                        <p className="text-xs text-slate-400">Live Departures</p>
                        {loadingDepartures && <span className="text-[10px] text-blue-400 animate-pulse">Updating...</span>}
                    </div>
                    
                    <div className="mt-2 space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                        {departures.length > 0 ? departures.map((dep, idx) => (
                            <div key={idx} className="flex justify-between items-center text-sm bg-slate-700/30 p-2 rounded border border-slate-700/50">
                                <div className="flex items-center space-x-2 overflow-hidden">
                                    <span className="font-bold text-white bg-slate-600 px-1.5 py-0.5 rounded text-xs min-w-[2.5em] text-center">
                                        {dep.line}
                                    </span>
                                    <span className="text-slate-300 truncate text-xs" title={dep.direction}>
                                        {dep.direction}
                                    </span>
                                </div>
                                <div className="text-right min-w-[60px]">
                                    <div className="text-white font-mono text-xs">{formatTime(dep.time)}</div>
                                    {dep.delay !== 0 && (
                                        <div className={`text-[10px] font-bold ${getDelayColor(dep.delay)}`}>
                                            {dep.delay > 0 ? `+${dep.delay}` : dep.delay} min
                                        </div>
                                    )}
                                </div>
                            </div>
                        )) : (
                            <div className="text-xs text-slate-500 text-center py-2">
                                {loadingDepartures ? 'Loading live data...' : 'No departures found'}
                            </div>
                        )}
                    </div>
                    <div className="mt-2 text-[10px] text-slate-600 text-center">
                        Data provided by Deutsche Bahn API
                    </div>
                </div>
             </div>
        ) : (
            <div className="space-y-6">
                {/* Grouped Routes List */}
                {Object.entries(
                    routes.reduce((acc, route) => {
                        const typeName = route.type || 'Other';
                        if (!acc[typeName]) acc[typeName] = [];
                        acc[typeName].push(route);
                        return acc;
                    }, {} as Record<string, Route[]>)
                ).sort(([a], [b]) => a.localeCompare(b)).map(([type, typeRoutes]) => (
                    <div key={type}>
                        <h3 className="text-xs font-bold text-slate-500 mb-2 uppercase tracking-wider sticky top-0 bg-slate-900/95 py-1 backdrop-blur-sm z-10">
                            {type}
                        </h3>
                        <div className="space-y-2">
                            {typeRoutes.map(route => (
                                <button
                                    key={route.uri}
                                    onClick={() => onSelectRoute(route)}
                                    className={`w-full text-left p-3 rounded-lg border transition-all flex items-center gap-3 group ${
                                        activeRoute?.uri === route.uri 
                                        ? 'bg-blue-600/20 border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.2)]' 
                                        : 'bg-slate-800 hover:bg-slate-700 border-slate-700'
                                    }`}
                                >
                                    <div 
                                        className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-sm shadow-md transition-transform group-hover:scale-105"
                                        style={{ backgroundColor: route.color || '#3b82f6', color: route.textColor || '#fff' }}
                                    >
                                        {route.shortName.substring(0, 3)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className={`font-semibold truncate ${
                                            activeRoute?.uri === route.uri ? 'text-blue-400' : 'text-slate-200 group-hover:text-white'
                                        }`}>
                                            {route.name}
                                        </div>
                                        <div className="text-xs text-slate-500 truncate mt-0.5">
                                            {route.type || 'Transport'} Route
                                        </div>
                                    </div>
                                    {activeRoute?.uri === route.uri && (
                                        <div className="w-2 h-2 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)] animate-pulse"></div>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
                {routes.length === 0 && (
                    <p className="text-slate-500 text-sm text-center py-4">Loading routes...</p>
                )}
            </div>
        )}
      </div>
      
      <div className="p-4 bg-slate-800/80 border-t border-slate-700 text-center">
        <p className="text-[10px] text-slate-500">
            Powered by Apache Jena Fuseki & Google Gemini
        </p>
      </div>
    </div>
  );
};

export default Sidebar;
