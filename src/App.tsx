import React, { useState, useMemo, useCallback } from 'react';
import Papa from 'papaparse';
import { 
  UploadCloud, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  PackageX, 
  Facebook, 
  Plane, 
  AlertCircle,
  BarChart3,
  PieChart as PieChartIcon,
  Percent,
  UserX
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { cn } from './lib/utils';

interface Order {
  orderId: string;
  date: string;
  status: string;
  revenue: number;
  itemCost: number;
  shippingCost: number;
  customerName: string;
}

const COLORS = ['#3b82f6', '#ef4444', '#f59e0b', '#10b981', '#8b5cf6'];

export default function App() {
  const [rawRows, setRawRows] = useState<any[]>([]);
  const [adSpend, setAdSpend] = useState<number>(0);
  const [profitMargin, setProfitMargin] = useState<number>(56); // Default 56% profit margin
  const [defaultShippingCost, setDefaultShippingCost] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = useCallback((file: File) => {
    setError(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.data && results.data.length > 0) {
          setRawRows(results.data);
        } else {
          setError('The CSV file appears to be empty or invalid.');
        }
      },
      error: (error) => {
        setError(`CSV Parsing error: ${error.message}`);
      }
    });
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  }, [handleFileUpload]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileUpload(e.target.files[0]);
    }
  }, [handleFileUpload]);

  // Process raw CSV rows into grouped orders
  const orders = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return [];

    const ordersMap = new Map<string, Order>();

    rawRows.forEach((row) => {
      const orderId = row['Name'] || row['Order ID'] || row['OrderID'];
      if (!orderId) return; // Skip empty rows

      const hasFulfillmentCol = 'Fulfillment Status' in row;
      const fulfillmentStatus = hasFulfillmentCol ? (row['Fulfillment Status'] || '').toLowerCase() : 'fulfilled';

      // RULE 1: Unfulfilled orders are ignored (treated as if they are not orders)
      if (hasFulfillmentCol && (fulfillmentStatus === 'unfulfilled' || fulfillmentStatus === '')) {
        return;
      }

      const hasFinancialCol = 'Financial Status' in row;
      const financialStatus = hasFinancialCol ? (row['Financial Status'] || '').toLowerCase() : 'paid';
      
      // RULE 2: Fulfilled but not paid are considered returns
      const isPaid = financialStatus === 'paid' || financialStatus === 'partially_refunded';
      const isReturned = !isPaid;

      const dateRaw = row['Created at'] || row['Date'] || new Date().toISOString();
      const date = dateRaw.split('T')[0].split(' ')[0];

      const lineQty = parseFloat(row['Lineitem quantity']) || 1;
      
      // Use Subtotal if available for accurate item cost, otherwise Total
      const orderBaseValue = parseFloat(row['Subtotal']) || parseFloat(row['Total']) || parseFloat(row['Revenue']) || 0;
      
      // Shipping Cost: Use explicit column if exists, otherwise fallback to global default * quantity
      const explicitShippingCost = parseFloat(row['Shipping Cost'] || row['ShippingCost'] || row['Air Cargo Cost']);
      const rowShippingCost = !isNaN(explicitShippingCost) ? explicitShippingCost : (defaultShippingCost * lineQty);

      const customerName = row['Billing Name'] || row['Shipping Name'] || row['Customer Name'] || 'Unknown Customer';

      if (ordersMap.has(orderId)) {
        const existing = ordersMap.get(orderId)!;
        existing.shippingCost += rowShippingCost;
        // We don't add orderBaseValue again because Shopify repeats the Total/Subtotal on every line item
      } else {
        // RULE 3: Profit margin is 56% (meaning Item Cost is 44% of the order value)
        const itemCost = orderBaseValue * (1 - (profitMargin / 100));

        ordersMap.set(orderId, {
          orderId,
          date,
          status: isReturned ? 'Returned' : 'Completed',
          revenue: isReturned ? 0 : orderBaseValue, // 0 revenue if returned, but we still paid for it
          itemCost: itemCost,
          shippingCost: rowShippingCost,
          customerName
        });
      }
    });

    return Array.from(ordersMap.values());
  }, [rawRows, profitMargin, defaultShippingCost]);

  // Calculations
  const metrics = useMemo(() => {
    let totalOrders = 0;
    let returnedOrders = 0;
    let totalRevenue = 0;
    let totalItemCost = 0;
    let totalShippingCost = 0;

    orders.forEach(order => {
      totalOrders++;
      if (order.status === 'Returned') {
        returnedOrders++;
      } else {
        totalRevenue += order.revenue;
      }
      // We pay item cost and shipping cost regardless of whether it was returned
      totalItemCost += order.itemCost;
      totalShippingCost += order.shippingCost;
    });

    const returnRate = totalOrders > 0 ? (returnedOrders / totalOrders) * 100 : 0;
    const totalCosts = totalItemCost + totalShippingCost + adSpend;
    const netProfit = totalRevenue - totalCosts;
    const actualProfitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    return {
      totalOrders,
      returnedOrders,
      returnRate,
      totalRevenue,
      totalItemCost,
      totalShippingCost,
      totalCosts,
      netProfit,
      actualProfitMargin
    };
  }, [orders, adSpend]);

  const costBreakdownData = useMemo(() => {
    return [
      { name: 'Item Costs (COGS)', value: metrics.totalItemCost },
      { name: 'Shipping Costs', value: metrics.totalShippingCost },
      { name: 'Facebook Ads', value: adSpend },
    ].filter(item => item.value > 0);
  }, [metrics, adSpend]);

  const revenueVsProfitData = useMemo(() => {
    const grouped: Record<string, { revenue: number, costs: number, profit: number }> = {};
    
    orders.forEach(order => {
      if (!grouped[order.date]) {
        grouped[order.date] = { revenue: 0, costs: 0, profit: 0 };
      }
      grouped[order.date].revenue += order.revenue;
      grouped[order.date].costs += (order.itemCost + order.shippingCost);
    });

    const dailyAdSpend = Object.keys(grouped).length > 0 ? adSpend / Object.keys(grouped).length : 0;

    return Object.keys(grouped).sort().map(date => {
      const dayCosts = grouped[date].costs + dailyAdSpend;
      return {
        date,
        Revenue: grouped[date].revenue,
        Profit: grouped[date].revenue - dayCosts
      };
    });
  }, [orders, adSpend]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-2 rounded-lg">
              <BarChart3 className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-semibold text-gray-900">Shopify Profit Analytics</h1>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        
        {/* Input Section */}
        <section className="space-y-6">
          {/* File Upload */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-medium mb-4 flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-blue-500" />
              Upload Shopify Orders Export
            </h2>
            
            <div 
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              className={cn(
                "border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer",
                isDragging ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400 bg-gray-50",
                rawRows.length > 0 && "border-green-500 bg-green-50"
              )}
              onClick={() => document.getElementById('csv-upload')?.click()}
            >
              <input 
                id="csv-upload" 
                type="file" 
                accept=".csv" 
                className="hidden" 
                onChange={handleFileInput}
              />
              <div className="flex flex-col items-center justify-center gap-3">
                <div className={cn(
                  "p-3 rounded-full",
                  rawRows.length > 0 ? "bg-green-100 text-green-600" : "bg-blue-100 text-blue-600"
                )}>
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {rawRows.length > 0 ? `${orders.length} fulfilled orders loaded` : "Click or drag your Shopify CSV export here"}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Unfulfilled orders will be automatically ignored.
                  </p>
                </div>
              </div>
            </div>
            
            {error && (
              <div className="mt-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <p>{error}</p>
              </div>
            )}
          </div>

          {/* Settings Section */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Ad Spend */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h2 className="text-sm font-medium text-gray-700 mb-3 flex items-center gap-2">
                <Facebook className="w-4 h-4 text-blue-600" />
                Total Facebook Ads Cost
              </h2>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <span className="text-gray-500 sm:text-sm">$</span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adSpend || ''}
                  onChange={(e) => setAdSpend(parseFloat(e.target.value) || 0)}
                  className="block w-full pl-7 pr-12 py-2 sm:text-sm border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                  placeholder="0.00"
                />
              </div>
            </div>

            {/* Profit Margin */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h2 className="text-sm font-medium text-gray-700 mb-3 flex items-center gap-2">
                <Percent className="w-4 h-4 text-orange-500" />
                Target Profit Margin
              </h2>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={profitMargin || ''}
                  onChange={(e) => setProfitMargin(parseFloat(e.target.value) || 0)}
                  className="block w-full pl-3 pr-12 py-2 sm:text-sm border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                  placeholder="56"
                />
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <span className="text-gray-500 sm:text-sm">%</span>
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-2">Used to calculate Item Cost (COGS)</p>
            </div>

            {/* Default Shipping Cost */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h2 className="text-sm font-medium text-gray-700 mb-3 flex items-center gap-2">
                <Plane className="w-4 h-4 text-indigo-500" />
                Avg Air Cargo / Shipping
              </h2>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <span className="text-gray-500 sm:text-sm">$</span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={defaultShippingCost || ''}
                  onChange={(e) => setDefaultShippingCost(parseFloat(e.target.value) || 0)}
                  className="block w-full pl-7 pr-12 py-2 sm:text-sm border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                  placeholder="0.00"
                />
              </div>
              <p className="text-xs text-gray-500 mt-2">Applied per item if not in CSV</p>
            </div>
          </div>
        </section>

        {/* Metrics Dashboard */}
        {orders.length > 0 && (
          <div className="space-y-6 animate-in fade-in duration-500">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard 
                title="Total Revenue" 
                value={formatCurrency(metrics.totalRevenue)}
                icon={<DollarSign className="w-5 h-5 text-green-600" />}
                trend={metrics.totalRevenue > 0 ? "positive" : "neutral"}
                subtitle="From paid & fulfilled orders"
              />
              <MetricCard 
                title="Net Profit" 
                value={formatCurrency(metrics.netProfit)}
                icon={metrics.netProfit >= 0 ? <TrendingUp className="w-5 h-5 text-blue-600" /> : <TrendingDown className="w-5 h-5 text-red-600" />}
                trend={metrics.netProfit >= 0 ? "positive" : "negative"}
                subtitle={`Actual margin: ${metrics.actualProfitMargin.toFixed(1)}%`}
              />
              <MetricCard 
                title="Return Rate" 
                value={`${metrics.returnRate.toFixed(1)}%`}
                icon={<PackageX className="w-5 h-5 text-orange-600" />}
                trend={metrics.returnRate > 10 ? "negative" : "neutral"}
                subtitle={`${metrics.returnedOrders} of ${metrics.totalOrders} fulfilled orders`}
              />
              <MetricCard 
                title="Total Shipping" 
                value={formatCurrency(metrics.totalShippingCost)}
                icon={<Plane className="w-5 h-5 text-indigo-600" />}
                trend="neutral"
                subtitle="Air cargo & fulfillment"
              />
            </div>

            {/* Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Main Chart */}
              <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-base font-medium text-gray-900 mb-6">Revenue vs Profit (Daily)</h3>
                <div className="h-[300px] w-full">
                  {revenueVsProfitData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={revenueVsProfitData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                        <XAxis 
                          dataKey="date" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fill: '#6b7280', fontSize: 12 }} 
                          dy={10}
                        />
                        <YAxis 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fill: '#6b7280', fontSize: 12 }}
                          tickFormatter={(value) => `$${value}`}
                        />
                        <Tooltip 
                          cursor={{ fill: '#f3f4f6' }}
                          contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                          formatter={(value: number) => [formatCurrency(value), undefined]}
                        />
                        <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                        <Bar dataKey="Revenue" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={50} />
                        <Bar dataKey="Profit" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={50} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                      Not enough date data to display chart
                    </div>
                  )}
                </div>
              </div>

              {/* Cost Breakdown */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-base font-medium text-gray-900 mb-6 flex items-center gap-2">
                  <PieChartIcon className="w-4 h-4 text-gray-500" />
                  Cost Breakdown
                </h3>
                <div className="h-[220px] w-full">
                  {costBreakdownData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={costBreakdownData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {costBreakdownData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip 
                          formatter={(value: number) => formatCurrency(value)}
                          contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                      No cost data available
                    </div>
                  )}
                </div>
                
                <div className="mt-4 space-y-3">
                  {costBreakdownData.map((item, index) => (
                    <div key={item.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                        <span className="text-gray-600">{item.name}</span>
                      </div>
                      <span className="font-medium text-gray-900">{formatCurrency(item.value)}</span>
                    </div>
                  ))}
                  <div className="pt-3 mt-3 border-t border-gray-100 flex items-center justify-between text-sm font-medium">
                    <span className="text-gray-900">Total Costs</span>
                    <span className="text-gray-900">{formatCurrency(metrics.totalCosts)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Cancelled / Returned Orders List */}
            {metrics.returnedOrders > 0 && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="p-6 border-b border-gray-200 flex items-center gap-2">
                  <UserX className="w-5 h-5 text-red-500" />
                  <h3 className="text-base font-medium text-gray-900">Cancelled / Returned Orders</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 text-gray-500 font-medium border-b border-gray-200">
                      <tr>
                        <th className="px-6 py-3">Order ID</th>
                        <th className="px-6 py-3">Customer Name</th>
                        <th className="px-6 py-3">Date</th>
                        <th className="px-6 py-3 text-right">Lost Cost (Item + Shipping)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {orders.filter(o => o.status === 'Returned').map((order) => (
                        <tr key={order.orderId} className="hover:bg-gray-50/50">
                          <td className="px-6 py-4 font-medium text-gray-900">{order.orderId}</td>
                          <td className="px-6 py-4 text-gray-600">{order.customerName}</td>
                          <td className="px-6 py-4 text-gray-600">{order.date}</td>
                          <td className="px-6 py-4 text-right text-red-600 font-medium">
                            -{formatCurrency(order.itemCost + order.shippingCost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty State */}
        {rawRows.length === 0 && (
          <div className="text-center py-20">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-100 mb-4">
              <BarChart3 className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900">No data to display</h3>
            <p className="text-gray-500 mt-1 max-w-sm mx-auto">
              Upload your raw Shopify orders CSV export to see your profit analytics.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

function MetricCard({ 
  title, 
  value, 
  icon, 
  trend, 
  subtitle 
}: { 
  title: string; 
  value: string | number; 
  icon: React.ReactNode;
  trend: 'positive' | 'negative' | 'neutral';
  subtitle?: string;
}) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{title}</p>
          <h4 className="text-2xl font-semibold text-gray-900 mt-1">{value}</h4>
        </div>
        <div className={cn(
          "p-2 rounded-lg",
          trend === 'positive' ? "bg-green-50" : 
          trend === 'negative' ? "bg-red-50" : "bg-gray-50"
        )}>
          {icon}
        </div>
      </div>
      {subtitle && (
        <p className="text-xs text-gray-500 mt-3">{subtitle}</p>
      )}
    </div>
  );
}

