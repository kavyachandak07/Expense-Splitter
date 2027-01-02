// Line drawing inspired by the main building at IIT Roorkee.
export default function Campus() {
  return <svg className="campus" viewBox="0 0 540 238" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <circle cx="365" cy="92" r="72" stroke="none" fill="var(--color-sun)" fillOpacity=".53"/>
    <path d="M60 121h130m160 0h130M52 128h136m164 0h136M54 135h118m196 0h118M60 121v91h420v-91M32 218h478M10 224h520"/>
    <path d="M214 109V90h112v19M211 90h118v-6H211zM220 84a50 50 0 0 1 100 0M230 84q4-50 40-50q-20 8-22 50m62 0q-4-50-40-50q20 8 22 50M270 34v50m-6-50V22h12v12m-6-12V8"/>
    <path d="M164 137l106-48 106 48zM191 131l79-35 79 35zM167 142h206M163 207h214m-221 5h228M152 78q8-4 15 4 5-10 14-8m-76-24q9-2 14 6 6-8 14-7"/>
    <circle cx="270" cy="116" r="10"/>
    <path d="M270 109v7l6 3"/>
    {[73, 106, 139, 381, 414, 447].map(x =>
      <path key={x} transform={`translate(${x} 0)`}
        d="M0 206v-46a10 10 0 0 1 20 0v46M-3 145h26M4 206v-45a6 6 0 0 1 12 0v45M-4 209h28"/>)}
    {[175, 211, 247, 283, 319, 355].map(x =>
      <path key={x} d={`M${x} 142h10v65h-10zm-3 6h16m-16 53h16`}/>)}
    {['translate(40)', 'translate(497)'].map(position =>
      <g key={position} transform={position}>
        <path d="M0 216v-96m0 37-13-18m13 32 17-20M0 185l-18-19M0 198l19-19"/>
        <path d="M0 195Q-43 198-23 142Q-23 119 0 90Q22 113 22 141Q46 192 0 195Z" fill="currentColor" fillOpacity=".16"/>
      </g>)}
  </svg>
}
