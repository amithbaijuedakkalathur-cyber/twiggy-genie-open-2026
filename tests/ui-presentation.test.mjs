import test from 'node:test';
import assert from 'node:assert/strict';
import {dishDietLabel,remainingConfirmationSeconds,formatCountdown,orderSteps,orderStatusLabel,orderDate,recommendationCopy} from '../web/ui.ts';
test('dish cards distinguish vegetarian, egg, meat and unknown diets',()=>{
 assert.equal(dishDietLabel('veg'),'Veg');assert.equal(dishDietLabel('egg'),'Egg');
 assert.equal(dishDietLabel('nonveg'),'Non-veg');assert.equal(dishDietLabel('unknown'),'Diet not listed');
});
test('confirmation countdown cannot become negative or misrepresent invalid preview timestamps',()=>{
 const now=Date.UTC(2026,11,27,12,0,0);
 const expiry=new Date(now+300000).toISOString();
 assert.equal(remainingConfirmationSeconds(expiry,now),300);
 assert.equal(remainingConfirmationSeconds(expiry,now+299900),1);
 assert.equal(remainingConfirmationSeconds(expiry,now+300001),0);
 assert.equal(remainingConfirmationSeconds('Design preview',now),null);
 assert.equal(formatCountdown(300),'5:00');assert.equal(formatCountdown(9),'0:09');
});
test('structured recommendations remove duplicate option text without dropping clarifications or dietary warnings',()=>{
 const text='Keeping your non-vegetarian preference.\nNo peanuts.\n1. Chicken Curry — Royal Point · ₹184 · about 31 min\n2. Fish Curry — Spice Co · ₹190 · about 28 min\nChoose one.\nYour cart is unchanged.';
 assert.deepEqual(recommendationCopy(text),{intro:'Keeping your non-vegetarian preference.\nNo peanuts.',end:'Choose one.\nYour cart is unchanged.'});
 assert.deepEqual(recommendationCopy('എന്തെങ്കിലും കഴിക്കണോ?'),{intro:'എന്തെങ്കിലും കഴിക്കണോ?',end:''});
 assert.deepEqual(recommendationCopy('1. Confirm your allergen preferences.'),{intro:'1. Confirm your allergen preferences.',end:''});
});
test('order timeline labels match the backend lifecycle, including terminal cancellation',()=>{
 assert.deepEqual(orderSteps.map(s=>s.key),['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']);
 assert.equal(orderStatusLabel('OUT_FOR_DELIVERY'),'On the way');
 assert.equal(orderStatusLabel('CANCELLED'),'Cancelled');
 assert.equal(orderDate('invalid'),'');assert.equal(orderDate(undefined),'');
 assert.match(orderDate('2026-12-27T12:00:00.000Z'),/27 Dec 2026/);
});
