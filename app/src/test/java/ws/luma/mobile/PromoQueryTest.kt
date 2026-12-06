package ws.luma.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class PromoQueryTest {
    @Test fun removesOnlyPromoParameterAndPreservesEncodedSignature() {
        assertEquals("ht=a%2Bb&t=1&hu=a%2F&bare", stripPromoParameter("ht=a%2Bb&fckz2=x&t=1&hu=a%2F&FCKZ2=y&bare"))
        assertEquals("t=1&ht=x", stripPromoParameter("t=1&ht=x"))
        assertEquals("", stripPromoParameter("fckz2=x"))
    }
}
