'use strict'
// Per-tab restaurant baskets store only dish IDs and quantities. Express calculates the bill.
window.foodhubBasket = {
  open(customer,restaurant,items){
    const key='fh8.cart.'+customer+'.'+restaurant
    const values=new Map()
    try{
      const stored=JSON.parse(sessionStorage.getItem(key)||'{}')
      for(const item of items){
        const qty=stored?.[item.id]
        if(Number.isInteger(qty)&&qty>0&&qty<=20&&values.size<50)values.set(item.id,qty)
      }
    }catch{}
    return {
      values,
      save(){
        try{
          if(values.size)sessionStorage.setItem(key,JSON.stringify(Object.fromEntries(values)))
          else sessionStorage.removeItem(key)
          return true
        }catch{return false}
      },
      clear(){values.clear();this.save()}
    }
  }
}
