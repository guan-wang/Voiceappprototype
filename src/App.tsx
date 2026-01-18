import { useState } from 'react';
import { PTTInterface } from './components/PTTInterface';

export default function App() {
  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center">
      <PTTInterface />
    </div>
  );
}
