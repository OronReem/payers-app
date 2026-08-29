import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useBill } from '../context/BillContext';
import { Copy, PartyPopper, Camera, Home, Pencil, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import HomeMenu from '../components/HomeMenu';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, addDoc, serverTimestamp, updateDoc, doc } from 'firebase/firestore';

const Results = () => {
  const { items, participants, globalTipPercent, updateParticipant, currentReceiptId, setCurrentReceiptId, isGuest } = useBill();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [editingParticipantId, setEditingParticipantId] = useState(null);
  const [editName, setEditName] = useState('');
  const savingRef = useRef(false);

  // Calculation Engine
  const { breakdowns, overallSubtotal, overallTip, overallGrandTotal } = useMemo(() => {
    let totals = {};
    participants.forEach(p => {
      totals[p.id] = { ...p, subtotal: 0, items: [] };
    });

    let overallSubtotal = 0;

    items.forEach(item => {
      const itemTotal = item.price * item.qty;
      overallSubtotal += itemTotal;

      if (item.assignedTo.length > 0) {
        // Split cost evenly among assigned
        const splitCost = itemTotal / item.assignedTo.length;
        const isShared = item.assignedTo.length > 1;
        item.assignedTo.forEach(pid => {
          if (totals[pid]) {
            totals[pid].subtotal += splitCost;
            totals[pid].items.push({ name: item.name, cost: splitCost, isShared });
          }
        });
      }
    });

    const tipMultiplier = globalTipPercent / 100;
    let grandTotal = 0;

    Object.values(totals).forEach(p => {
      p.tipShare = p.subtotal * tipMultiplier;
      p.grandTotal = p.subtotal + p.tipShare;
      grandTotal += p.grandTotal;
    });

    return {
      breakdowns: Object.values(totals),
      overallSubtotal,
      overallTip: overallSubtotal * tipMultiplier,
      overallGrandTotal: overallSubtotal * (1 + tipMultiplier)
    };
  }, [items, participants, globalTipPercent]);

  useEffect(() => {
    // Guest Mode: Do not save anything to Firestore
    if (isGuest) return;

    // Attempt Firestore update/save only if we have participants and we're logged in
    if (breakdowns.length === 0 || !currentUser) return;

    // Prevent a second effect run from firing a duplicate addDoc/updateDoc
    // before the previous write has resolved (e.g. React.StrictMode).
    if (savingRef.current) return;
    savingRef.current = true;

    const record = {
      date: new Date().toISOString(),
      overallGrandTotal,
      participants: breakdowns,
      items,
      updatedAt: serverTimestamp()
    };

    const save = async () => {
      try {
        if (currentReceiptId) {
          // Update existing document
          await updateDoc(doc(db, 'users', currentUser.uid, 'receipts', currentReceiptId), record);
        } else {
          // Create new document
          const docRef = await addDoc(collection(db, 'users', currentUser.uid, 'receipts'), {
            ...record,
            createdAt: serverTimestamp()
          });
          setCurrentReceiptId(docRef.id);
        }
      } catch (err) {
        console.error('Firestore save failed:', err);
      } finally {
        savingRef.current = false;
      }
    };

    save();
  }, [breakdowns, items, overallGrandTotal, currentUser, currentReceiptId, setCurrentReceiptId, isGuest]);

  const handleCopySummary = () => {
    let text = "🍽️ PAYERS Breakdown\n\n";
    breakdowns.forEach(p => {
      text += `🔹 ${p.name}: ${p.grandTotal.toFixed(2)}\n`;
    });
    text += `\nSubtotal: ${overallSubtotal.toFixed(2)}`;
    text += `\nTip (${globalTipPercent}%): ${overallTip.toFixed(2)}`;
    text += `\nTotal Table: ${overallGrandTotal.toFixed(2)}`;
    
    navigator.clipboard.writeText(text);
    alert('Summary copied to clipboard!');
  };

  const handleSaveName = (id) => {
    updateParticipant(id, editName);
    setEditingParticipantId(null);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="p-6 bg-[#e0f0ea] min-h-screen pb-40"
    >
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <PartyPopper className="w-8 h-8 text-black" />
          <h2 className="text-2xl font-extrabold text-black">Final Results</h2>
        </div>
        <div className="flex items-center gap-2">
          {isGuest && (
            <span className="bg-black/10 text-black text-[10px] font-black px-2 py-1 rounded-md uppercase tracking-tighter">
              Guest Mode
            </span>
          )}
          <HomeMenu />
        </div>
      </div>

      <div className="space-y-3 mb-8">
        {breakdowns.map(person => (
          <div key={person.id} className="bg-[#f0f7f4] rounded-xl p-3 shadow-sm border border-gray-100 overflow-hidden relative">
            <div className={`absolute top-0 left-0 w-1.5 h-full`} style={{backgroundColor: person.color}}></div>
            <div className="flex justify-between items-center mb-2 pl-2 border-b border-gray-100 pb-2">
              <div className="flex-1">
                {editingParticipantId === person.id ? (
                  <div className="flex items-center gap-1">
                    <input 
                      type="text" 
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="text-lg font-bold text-black border-2 border-[#a4c3b2] outline-none bg-white rounded px-2 py-0.5 w-full max-w-[150px] shadow-sm"
                      autoFocus
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSaveName(person.id); }}
                    />
                    <button onClick={() => handleSaveName(person.id)} className="p-2 hover:bg-[#a4c3b2] rounded bg-[#cce3de] transition shadow-sm ml-1">
                      <Check className="w-4 h-4 text-black" />
                    </button>
                  </div>
                ) : (
                  <button 
                    onClick={() => { setEditingParticipantId(person.id); setEditName(person.name); }}
                    className="flex items-center gap-2 px-3 py-1 min-w-[120px] bg-white border border-[#a4c3b2] rounded-lg shadow-sm hover:bg-[#f0f7f4] transition text-left"
                  >
                    <span className="font-bold text-lg text-black truncate">{person.name}</span>
                    <Pencil className="w-4 h-4 text-black opacity-60 ml-auto shrink-0" />
                  </button>
                )}
              </div>
              <span className="text-lg font-black text-black ml-2">{person.grandTotal.toFixed(2)}</span>
            </div>
            
            <div className="space-y-1 pl-2">
              {person.items.map((item, idx) => (
                <div key={idx} className="flex justify-between text-xs text-black font-medium">
                  <span>{item.name} {item.isShared && <span className="font-bold ml-1">(Shared)</span>}</span>
                  <span className="font-bold text-black">{item.cost.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between text-xs text-black font-bold pt-1">
                <span>Tip Contribution</span>
                <span className="text-black">{person.tipShare.toFixed(2)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[#f0f7f4] border-2 border-black text-black rounded-3xl p-6 mb-8 relative overflow-hidden shadow-lg">
        <div className="relative z-10 space-y-2">
          <div className="flex justify-between text-black font-medium">
            <span>Subtotal</span>
            <span>{overallSubtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-black font-medium">
            <span>Total Tip ({globalTipPercent}%)</span>
            <span>{overallTip.toFixed(2)}</span>
          </div>
          <div className="border-t border-gray-700 pt-3 mt-3 flex justify-between font-bold text-xl">
            <span>Table Total</span>
            <span className="text-black">{overallGrandTotal.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-[#f0f7f4] p-4 border-t border-gray-100 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)] space-y-3">
        <button 
          onClick={handleCopySummary}
          className="w-full flex items-center justify-center gap-2 bg-[#a4c3b2] border border-black text-black py-4 rounded-2xl font-bold text-lg shadow-md hover:bg-blue-700 transition"
        >
          <Copy className="w-5 h-5" />
          Copy Summary to WhatsApp
        </button>

        <button 
          onClick={() => navigate('/scan')}
          className="w-full flex items-center justify-center gap-2 bg-[#cce3de] text-black py-4 rounded-2xl font-bold text-lg shadow-sm hover:bg-[#a4c3b2] transition"
        >
          <Camera className="w-5 h-5" />
          Scan New Receipt
        </button>
      </div>
    </motion.div>
  );
};

export default Results;
