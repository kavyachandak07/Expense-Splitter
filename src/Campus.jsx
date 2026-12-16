// A stylised view of the domed main building and campus lawns.
export default function Campus() {
  return <svg aria-hidden="true" viewBox="0 0 500 220"
    className="absolute bottom-0 right-0 h-32 sm:h-auto sm:w-[42%] lg:w-[48%]">
    <circle cx="360" cy="112" r="87" fill="#ffda92"/>
    <path d="M90 62q8-4 14 4q4-9 14-9m14-19q7-3 12 4q4-8 12-8" fill="none" stroke="#96cfad" strokeWidth="3"/>
    <path d="M0 220Q60 90 160 145T500 90V220" fill="#256657"/>
    <path fill="#c1e3c9" d="M75 130H465V205H75zM225 120V89H315V120"/>
    {Array.from({length: 16}, (_, i) =>
      <path key={i} transform={`translate(${83+i*24} 0)`} fill="#286256"
        d="M0 190V157a7 7 0 0 1 14 0V190Z"/>)}
    <path fill="#fff3ce" d="M72 127H468V138H72zM221 89a49 49 0 0 1 98 0zM265 50V29H275V50M270 29V13H272V29"/>
    <path fill="#77b09c" d="M216 87H324V95H216zM186 137H354V194H186z"/>
    <path fill="#fff3ce" d="M174 137L270 96L366 137Z M178 190H362V198H178Z M168 198H372V205H168Z"/>
    <path fill="#488778" d="M208 130L270 104L332 130Z"/>
    {[190,220,250,280,310,340].map(x =>
      <rect key={x} x={x} y="137" width="11" height="54" fill="#fff3ce"/>)}
    {[50,104,408,458,490].map((x,i) =>
      <g key={x} fill={i%2 ? '#39876b' : '#145344'}>
        <ellipse cx={x} cy="153" rx="24" ry={42+i*5}/>
        <rect x={x-3} y="160" width="6" height="50" fill="#073e35"/>
      </g>)}
    <path fill="#539875" d="M0 220Q210 189 500 210V220Z"/>
    <path fill="#164d41" d="M0 220Q100 195 300 220M320 220Q440 183 500 200V220"/>
  </svg>
}
