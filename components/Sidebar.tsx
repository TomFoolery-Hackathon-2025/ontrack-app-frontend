import React from 'react';
import { Route, Station } from '../types';

interface SidebarProps {
  routes: Route[];
  activeRoute: Route | null;
  onSelectRoute: (route: Route) => void;
  onReset: () => void;
  selectedStation: Station | null;
  stationRoutes?: Route[];
}

const Sidebar: React.FC<SidebarProps> = ({ 
  routes, 
  activeRoute, 
  onSelectRoute, 
  onReset,
  selectedStation,
  stationRoutes = []
}) => {
  return (
    <div className="absolute left-4 top-4 bottom-4 w-80 bg-slate-900/90 backdrop-blur-md border border-slate-700 rounded-xl flex flex-col shadow-2xl overflow-hidden z-10 transition-all">
      <div className="p-5 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-teal-400">
            TransGraph
        </h1>
        <p className="text-xs text-slate-400 mt-1">Knowledge Graph Dashboard</p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        
        {/* Connection Status Mock */}
        <div className="flex items-center space-x-2 text-xs text-green-400 mb-4 bg-green-900/20 p-2 rounded border border-green-800">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
            <span>Connected to SPARQL Endpoint</span>
        </div>

        {selectedStation && (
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
                    <div className="flex flex-wrap gap-2">
                        {stationRoutes.length > 0 ? stationRoutes.map(route => (
                            <button 
                                key={route.uri}
                                onClick={() => onSelectRoute(route)}
                                className="px-2 py-1 rounded text-xs font-bold text-white hover:opacity-80 transition-opacity"
                                style={{ backgroundColor: route.color || '#333', color: route.textColor || '#fff' }}
                            >
                                {route.shortName}
                            </button>
                        )) : (
                            <span className="text-xs text-slate-500">Loading routes...</span>
                        )}
                    </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-700">
                    <p className="text-xs text-slate-400">Real-time Arrivals</p>
                    <div className="mt-2 space-y-2">
                        <div className="flex justify-between text-sm">
                            <span className="text-blue-400 font-medium">U35</span>
                            <span>2 min</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-orange-400 font-medium">BUS 101</span>
                            <span>5 min</span>
                        </div>
                    </div>
                </div>
             </div>
        )}

        <div>
            <div className="flex justify-between items-center mb-2">
                <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Routes</h2>
                {activeRoute && (
                    <button onClick={onReset} className="text-xs text-blue-400 hover:text-blue-300">Show All</button>
                )}
            </div>
            
            <div className="space-y-2">
            {routes.map(route => (
                <button
                key={route.uri}
                onClick={() => onSelectRoute(route)}
                className={`w-full text-left p-3 rounded-lg border transition-all duration-200 flex items-center justify-between group
                    ${activeRoute?.uri === route.uri 
                        ? 'bg-blue-600/20 border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.2)]' 
                        : 'bg-slate-800 border-slate-700 hover:bg-slate-700 hover:border-slate-500'
                    }`}
                >
                <div className="flex items-center space-x-3">
                    <span 
                        className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold shadow-sm"
                        style={{ backgroundColor: route.color || '#333', color: route.textColor || '#fff' }}
                    >
                        {route.shortName.substring(0, 3)}
                    </span>
                    <span className="text-sm font-medium text-slate-200 group-hover:text-white truncate max-w-[140px]">
                        {route.name}
                    </span>
                </div>
                {activeRoute?.uri === route.uri && (
                    <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></div>
                )}
                </button>
            ))}
            {routes.length === 0 && (
                <p className="text-slate-500 text-sm text-center py-4">Loading routes...</p>
            )}
            </div>
        </div>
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
