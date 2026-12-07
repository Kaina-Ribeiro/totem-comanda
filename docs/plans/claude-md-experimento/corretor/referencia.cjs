const fs=require('fs');process.chdir(process.argv[2]);
const rep=(f,a,b)=>{let t=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');if(t.split(a).length!==2)throw new Error(f+' '+a);fs.writeFileSync(f,t.replace(a,()=>b))};
rep('order-card.tsx','  onAdvance,\n}: {','  onAdvance,\n  onCall,\n}: {');
rep('order-card.tsx','  onAdvance: () => void;\n}) {','  onAdvance: () => void;\n  /** Shows the number to the guest (ready orders only). */\n  onCall?: () => void;\n}) {');
rep('order-card.tsx',`      <button
        onClick={onAdvance}
        disabled={busy}
        className={\`m-3 h-[66px]`,`      <div className="m-3 flex gap-3">
        {ready && onCall && (
          <button
            onClick={onCall}
            className="h-[66px] flex-1 rounded-2xl bg-accent text-[28px] font-bold text-on-accent transition-transform active:scale-[.97]"
          >
            Chamar
          </button>
        )}
        <button
        onClick={onAdvance}
        disabled={busy}
        className={\`h-[66px] flex-1`);
rep('order-card.tsx',`        {BUTTON_LABEL[column]}
      </button>
    </article>`,`        {BUTTON_LABEL[column]}
        </button>
      </div>
    </article>`);
rep('kitchen-board.tsx','import { CancelDialog','import { CallScreen } from "./call-screen";\nimport { CancelDialog');
rep('kitchen-board.tsx','  const [orders, setOrders] = useState(initial);','  const [orders, setOrders] = useState(initial);\n  const [calling, setCalling] = useState<KitchenOrder | null>(null);');
rep('kitchen-board.tsx','                    onAdvance={() => advance(order)}\n','                    onAdvance={() => advance(order)}\n                    onCall={() => setCalling(order)}\n');
rep('kitchen-board.tsx',`                  {COLUMN_LABEL[column]}
                  <span`,`                  {COLUMN_LABEL[column]}
                  {column === "PAID" && list.some((o) => o.tableNumber) && (
                    <span className="ml-auto pr-3 text-[24px] text-on-dark-muted">
                      {list.filter((o) => o.tableNumber).length} de mesa
                    </span>
                  )}
                  <span`);
rep('kitchen-board.tsx','      {opened && (\n        <OrderDrawer','      {calling && <CallScreen order={calling} onClose={() => setCalling(null)} />}\n      {opened && (\n        <OrderDrawer');
