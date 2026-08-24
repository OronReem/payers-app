import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useBill } from '../context/BillContext';
import { useNavigate } from 'react-router-dom';
import HomeMenu from '../components/HomeMenu';
import { Users, Settings2, ArrowRight, Home, Plus, Minus } from 'lucide-react';

const Splitter = () => {
  const { 
    items, 
    participants, 
    generateParticipants,
    toggleItemAssignment, 
    globalTipPercent, 
    setGlobalTipPercent 
  } = useBill();
  
  const navigate = useNavigate();
  const [peopleCount, setPeopleCount] = useState('1'); // Default to 1
  const [activeParticipant, setActiveParticipant] = useState(null);
  const [customTip, setCustomTip] = useState('');
  const [isCustomActive, setIsCustomActive] = useState(false);
  const [showAssignWarning, setShowAssignWarning] = useState(false);
  const warningTimeoutRef = useRef(null);

  const unassignedCount = items.filter(i => i.assignedTo.length === 0).length;

  const handleCalculateResults = () => {
    if (participants.length === 0) return;

    if (unassignedCount > 0) {
      clearTimeout(warningTimeoutRef.current);
      setShowAssignWarning(true);
      warningTimeoutRef.current = setTimeout(() => setShowAssignWarning(false), 2500);
      return;
    }

    navigate('/results');
  };

  const handleGenerate = () => {
    const count = parseInt(peopleCount, 10);
    if (!isNaN(count) && count > 0) {
      generateParticipants(count);
      setActiveParticipant(null); // Reset active selection
    }
  };

  React.useEffect(() => {
    if (participants.length === 0) {
      generateParticipants(1);
    }
  }, []);

  React.useEffect(() => {
    return () => clearTimeout(warningTimeoutRef.current);
  }, []);

  const handlePeopleCountChange = (val) => {
    // Basic number check
    if (val === '') {
      setPeopleCount('');
      return;
    }
    const count = parseInt(val, 10);
    if (!isNaN(count)) {
      const safeCount = Math.max(1, count);
      setPeopleCount(safeCount.toString());
      generateParticipants(safeCount);
    }
  };

  const handleCustomTipChange = (e) => {
    const val = e.target.value;
    setCustomTip(val);
    const num = parseFloat(val);
    if (!isNaN(num)) {
      setGlobalTipPercent(num);
      setIsCustomActive(true);
    } else {
      setIsCustomActive(false);
    }
  };

  // Generates a linear gradient across the entire row corresponding to selected participants
  const generateLineBackground = (assignedIds) => {
    if (assignedIds.length === 0) return '';
    if (assignedIds.length === 1) {
      const p = participants.find(x => x.id === assignedIds[0]);
      return p ? p.color : ''; // Return solid hex color
    }
    
    // For multiple assignments, create a striped linear gradient proportionally
    const step = 100 / assignedIds.length;
    let gradientStr = '';
    assignedIds.forEach((id, index) => {
      const p = participants.find(x => x.id === id);
      if (p) {
        const start = index * step;
        const end = (index + 1) * step;
        gradientStr += `${p.color} ${start}%, ${p.color} ${end}%${index < assignedIds.length - 1 ? ', ' : ''}`;
      }
    });
    return `linear-gradient(to right, ${gradientStr})`;
  };

  return (
    <motion.div 
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -50 }}
      className="flex flex-col min-h-screen bg-[#e0f0ea] pb-28"
    >
      <div className="bg-[#f0f7f4] p-6 shadow-sm sticky top-0 z-10 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Settings2 className="w-8 h-8 text-black" />
            <h2 className="text-xl font-bold text-black">Setup Table</h2>
          </div>
          <HomeMenu />
        </div>
        
        {/* Tip Config - Moved Up */}
        <div>
          <label className="text-[10px] font-black text-black/50 uppercase tracking-widest mb-2 block">Service Tip</label>
          <div className="flex flex-wrap gap-2">
            {[0, 10, 12, 15].map((tip) => (
              <button 
                key={tip}
                onClick={() => {
                  setGlobalTipPercent(tip);
                  setCustomTip('');
                  setIsCustomActive(false);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-sm font-bold transition min-w-[50px] ${
                  globalTipPercent === tip && !isCustomActive
                    ? 'bg-[#a4c3b2] border border-black text-black shadow-md' 
                    : 'bg-[#cce3de] text-black hover:bg-[#a4c3b2]'
                }`}
              >
                {tip}%
              </button>
            ))}
            <div className="flex-[0.6] flex items-center gap-1 min-w-[80px]">
              <input 
                type="number"
                placeholder="Custom"
                value={customTip}
                onChange={handleCustomTipChange}
                className={`w-full py-2 px-1 text-center rounded-xl text-sm font-bold border-2 outline-none transition [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                  isCustomActive 
                    ? 'bg-[#a4c3b2] border-black text-black shadow-md' 
                    : 'border-transparent bg-[#cce3de] text-black focus:border-[#a4c3b2]/50'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Number of People Setup - Moved Down */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1">
             <label className="text-[10px] font-black text-black/50 uppercase tracking-widest mb-1.5 block">N. People</label>
             <div className="flex items-center bg-[#cce3de] rounded-xl px-2 py-2 w-full shadow-inner">
              <button 
                onClick={() => {
                  const current = parseInt(peopleCount, 10) || 1;
                  handlePeopleCountChange(Math.max(1, current - 1).toString());
                }}
                className="p-1.5 hover:bg-black/10 rounded-lg transition"
              >
                <Minus className="w-4 h-4 text-black" />
              </button>
              <input 
                type="number" 
                min="1"
                value={peopleCount}
                onChange={(e) => handlePeopleCountChange(e.target.value)}
                className="bg-transparent outline-none flex-1 text-center text-sm font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button 
                onClick={() => {
                  const current = parseInt(peopleCount, 10) || 0;
                  handlePeopleCountChange((current + 1).toString());
                }}
                className="p-1.5 hover:bg-black/10 rounded-lg transition"
              >
                <Plus className="w-4 h-4 text-black" />
              </button>
            </div>
          </div>
          <div className="flex-1 pt-5">
            <p className="text-[10px] font-bold text-black/40 italic leading-tight">
              Table updates instantly as you change values
            </p>
          </div>
        </div>

        <div className="border-t border-dashed border-gray-200"></div>

        {/* Generated Colors / People Selection */}
        {participants.length > 0 && (
          <div>
            <p className="text-sm font-bold text-black mb-3 block">1. Tap a color to select a person:</p>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {participants.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setActiveParticipant(p.id)}
                  className={`flex flex-col items-center justify-center p-2 rounded-xl border-2 transition-all ${
                    activeParticipant === p.id 
                      ? 'border-pay-gray-dark bg-[#cce3de] scale-105 shadow-md' 
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <div 
                    className="w-10 h-10 rounded-full border-2 border-white shadow-sm mb-1"
                    style={{ backgroundColor: p.color }}
                  ></div>
                  <span className="text-[10px] font-extrabold text-black uppercase tracking-wide">P{i + 1}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Item List Assignment */}
      <div className="flex-1 p-4 space-y-3">
        {participants.length > 0 && (
          <p className="text-sm font-bold text-black mb-2 px-1">2. Tap items they ate to split:</p>
        )}
        
        {participants.length === 0 ? (
          <div className="text-center text-black mt-10 font-medium px-8 leading-relaxed">
            Set the number of people above to generate color assignments.
          </div>
        ) : (
          items.map((item) => {
            const isFullyUnassigned = item.assignedTo.length === 0;
            return (
              <button 
                key={item.id} 
                onClick={() => {
                  if (activeParticipant) {
                    toggleItemAssignment(item.id, activeParticipant)
                  }
                }}
                className={`w-full flex items-center p-4 rounded-2xl shadow-sm border transition-all ${
                  isFullyUnassigned ? 'bg-[#f0f7f4] border-gray-200 hover:border-pay-gray-dark' : 'border-transparent shadow-md transform scale-[1.01]'
                }`}
                style={{ background: isFullyUnassigned ? '' : generateLineBackground(item.assignedTo) }}
              >
                {/* Product Info */}
                <div className="flex-1 text-left">
                  <div className={`font-bold text-lg leading-tight ${isFullyUnassigned ? 'text-black' : 'text-black'}`}>{item.name}</div>
                  <div className={`text-sm font-semibold mt-1 ${isFullyUnassigned ? 'text-black' : 'text-black'}`}>
                    {(item.price * item.qty).toFixed(2)} <span className="opacity-75">(x{item.qty})</span>
                  </div>
                </div>
                
                {/* Assignment Indicator */}
                {!isFullyUnassigned && (
                  <div className="w-8 h-8 rounded-full bg-[#f0f7f4]/20 backdrop-blur-sm border-2 border-white/50 flex items-center justify-center flex-shrink-0 ml-3">
                    <span className="text-black font-black text-sm">✓</span>
                  </div>
                )}
              </button>
            )
          })
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-[#f0f7f4] p-4 border-t border-gray-100 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)] relative">
        <AnimatePresence>
          {showAssignWarning && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="absolute left-4 right-4 -top-14 bg-black text-white text-sm font-bold text-center py-3 px-4 rounded-xl shadow-lg"
            >
              Assign all items before continuing ({unassignedCount} item{unassignedCount !== 1 ? 's' : ''} left)
            </motion.div>
          )}
        </AnimatePresence>
        <button
          onClick={handleCalculateResults}
          disabled={participants.length === 0}
          aria-disabled={participants.length === 0 || unassignedCount > 0}
          className={`w-full flex items-center justify-center gap-2 border-2 border-black text-black py-4 rounded-2xl font-bold text-lg shadow-md transition ${
            participants.length === 0 || unassignedCount > 0
              ? 'bg-[#a4c3b2] opacity-50'
              : 'bg-[#a4c3b2] hover:bg-[#cce3de]'
          }`}
        >
          Calculate Results
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </motion.div>
  );
};

export default Splitter;
